import { once } from "node:events";
import { request } from "node:http";
import { json } from "node:stream/consumers";
import { setTimeout as sleep } from "node:timers/promises";
import { sql } from "kysely";
import { fromKysely } from "pg-boss";
import { expect, onTestFinished, test } from "vitest";
import { start } from "../src/server.ts";
import { ADMIN_DATABASE_URL, emptyDatabase, migratedDatabase, testConfig } from "./support.ts";

async function startServer() {
  const { url, db } = await migratedDatabase();
  const server = await start(testConfig({ DATABASE_URL: url }));
  return { ...server, db };
}

test.each([
  ["a superuser", async () => ADMIN_DATABASE_URL, "SUPERUSER"],
  ["a database without the migrations", emptyDatabase, "Run the migrations first"],
])("the server does not start with %s", async (_name, database, message) => {
  await expect(start(testConfig({ DATABASE_URL: await database() }))).rejects.toThrow(message);
});

test("a job is saved only when its transaction commits", async () => {
  const { boss, db, stop } = await startServer();
  onTestFinished(stop);
  await boss.createQueue("test");
  const send = (body: string) =>
    db.transaction().execute(async (trx) => {
      await boss.send("test", { body }, { db: fromKysely(trx) });
      if (body === "lost") throw new Error("rollback");
    });

  await expect(send("lost")).rejects.toThrow("rollback");
  await send("kept");

  const { rows } = await sql`select data from pgboss.job where name = 'test'`.execute(db);
  expect(rows).toEqual([{ data: { body: "kept" } }]);
});

test("stopping lets the running request and job finish", async () => {
  const { boss, db, port, stop } = await startServer();
  await boss.createQueue("slow");
  const started = Promise.withResolvers<void>();
  await boss.work("slow", { pollingIntervalSeconds: 0.5 }, async () => {
    started.resolve();
    await sleep(1_000);
  });
  await boss.send("slow", {});
  await started.promise;

  // The server has the headers and half of the body when it is told to stop.
  const running = request({
    port,
    method: "POST",
    path: "/api/auth/sign-in/username",
    headers: { "Content-Type": "application/json", Origin: "http://app.localhost" },
  });
  const answered = once(running, "response");
  running.write('{"username":"khong-ton-tai",');
  await sleep(200);
  const stopped = stop();
  await sleep(200);
  await expect(fetch(`http://127.0.0.1:${port}/health`)).rejects.toThrow();
  running.end('"password":"khong-ton-tai"}');

  const [response] = await answered;
  expect(response.statusCode).toBe(422);
  expect(await json(response)).toHaveProperty("code");
  await stopped;
  const { rows } = await sql`select state from pgboss.job where name = 'slow'`.execute(db);
  expect(rows).toEqual([{ state: "completed" }]);
});
