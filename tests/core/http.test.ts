import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { type AddressInfo, createServer } from "node:net";
import { createRoute, z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { createApp } from "../../src/app.ts";
import { createRouter } from "../../src/core/http.ts";
import { logger } from "../../src/core/logger.ts";
import { createDatabase } from "../../src/db/database.ts";
import { migratedDatabase, testConfig } from "../support.ts";

afterEach(() => void vi.restoreAllMocks());

/** The app without a reachable database, plus a few routes that fail. */
function failingApp() {
  const config = testConfig();
  const app = createApp(config, createDatabase(config.DATABASE_URL));
  const router = createRouter();
  router.openapi(
    createRoute({
      method: "post",
      path: "/grades",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: z.object({ attempts: z.int() }) } },
        },
      },
      responses: { 204: { description: "Saved" } },
    }),
    (c) => c.body(null, 204),
  );
  router.get("/denied", () => {
    throw new HTTPException(403, { message: "Not your group." });
  });
  router.get("/crash", () => {
    throw new Error("password is hunter2");
  });
  app.route("/test", router);
  return app;
}

const headers = { "X-Request-ID": "error-test", "Content-Type": "application/json" };

test.each([
  ["/missing", 404, { title: "Not Found", detail: "Not Found" }],
  ["/test/denied", 403, { title: "Forbidden", detail: "Not your group." }],
  [
    "/test/crash",
    500,
    { title: "Internal Server Error", detail: "The server could not process the request." },
  ],
  ["/ready", 503, { title: "Service Unavailable", detail: "The database is not available." }],
])("%s answers %i as problem details", async (path, status, expected) => {
  const response = await failingApp().request(path, { headers });

  expect(response.status).toBe(status);
  expect(response.headers.get("Content-Type")).toBe("application/problem+json");
  expect(response.headers.get("X-Request-ID")).toBe("error-test");
  expect(await response.json()).toEqual({
    type: "about:blank",
    status,
    request_id: "error-test",
    ...expected,
  });
});

test("an unexpected error is logged with its cause", async () => {
  const log = vi.spyOn(logger, "error");
  await failingApp().request("/test/crash");
  expect(log).toHaveBeenCalledWith(
    { err: expect.objectContaining({ message: "password is hunter2" }) },
    "Unhandled exception",
  );
});

test.each([
  ["a wrong value", '{"attempts":"hunter2"}', 422],
  ["broken JSON", '{"attempts":hunter2', 400],
])("%s is refused without repeating it", async (_name, body, status) => {
  const response = await failingApp().request("/test/grades", { method: "POST", headers, body });

  expect(response.status).toBe(status);
  expect(response.headers.get("Content-Type")).toBe("application/problem+json");
  expect(await response.text()).not.toContain("hunter2");
});

test("a validation error names the invalid field", async () => {
  const response = await failingApp().request("/test/grades", {
    method: "POST",
    headers,
    body: '{"attempts":"hunter2"}',
  });
  expect(await response.json()).toMatchObject({
    errors: [{ type: "invalid_type", loc: ["json", "attempts"], msg: expect.any(String) }],
  });
});

test("a form posted from another subdomain is refused", async () => {
  const response = await failingApp().request("/test/grades", {
    method: "POST",
    headers: { "Content-Type": "text/plain", Origin: "http://www.localhost" },
    body: "{}",
  });
  expect(response.status).toBe(403);
  expect(response.headers.get("Content-Type")).toBe("application/problem+json");
});

test("a body over the limit is refused", async () => {
  const response = await failingApp().request("/test/grades", {
    method: "POST",
    headers,
    body: `"${"x".repeat(1024 * 1024)}"`,
  });
  expect(response.status).toBe(413);
});

test.each(["two words", "x".repeat(300)])("an unsafe request ID is replaced", async (value) => {
  const response = await failingApp().request("/health", { headers: { "X-Request-ID": value } });
  expect(response.headers.get("X-Request-ID")).toMatch(/^[\da-f-]{36}$/);
});

test("readiness fails in time when the database accepts a connection but never answers", async () => {
  const silent = createServer().listen(0, "127.0.0.1");
  onTestFinished(() => void silent.close());
  await once(silent, "listening");
  const { port } = silent.address() as AddressInfo;
  const db = createDatabase(`postgres://x:x@127.0.0.1:${port}/x`);
  expect((await createApp(testConfig(), db).request("/ready")).status).toBe(503);
}, 4_000);

test("health, readiness and system info", async () => {
  const { db } = await migratedDatabase();
  const app = createApp(testConfig(), db);
  for (const path of ["/health", "/ready", "/api/v1/health", "/api/v1/health/ready"]) {
    const response = await app.request(path);
    expect([path, response.status, await response.json()]).toEqual([path, 200, { status: "ok" }]);
  }
  expect(await (await app.request("/api/v1/")).json()).toEqual({
    status: "ok",
    name: "OpenSchola API",
    version: expect.any(String),
    environment: "development",
  });
});

test("the log of a database error leaves out the values of the row", async () => {
  const { url } = await migratedDatabase();
  const lines = execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      `import { sql } from "kysely";
       import { logger } from "./src/core/logger.ts";
       import { createDatabase } from "./src/db/database.ts";
       const db = createDatabase(${JSON.stringify(url)});
       await sql\`create table note (body text not null, day date not null)\`.execute(db);
       await sql\`insert into note values ('hunter2', null)\`.execute(db)
         .catch((err) => logger.error({ err }, "failed"));
       await sql\`select \${'hunter2 "quoted"'}::uuid\`.execute(db)
         .catch((err) => logger.error({ err }, "failed"));
       await db.destroy();`,
    ],
    { encoding: "utf8" },
  );
  expect(lines).toContain("not-null constraint");
  expect(lines).toContain("invalid input syntax for type uuid");
  expect(lines).not.toContain("hunter2");
});
