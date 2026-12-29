import { setTimeout as sleep } from "node:timers/promises";
import { createRoute, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { type Kysely, sql } from "kysely";
import packageJson from "../../package.json" with { type: "json" };
import type { Database } from "../db/database.ts";
import { createRouter, problemResponse } from "./http.ts";
import { logger } from "./logger.ts";

const StatusSchema = z.object({ status: z.literal("ok") }).openapi("Status");
const SystemInfoSchema = StatusSchema.extend({
  name: z.string(),
  version: z.string(),
  environment: z.string(),
}).openapi("SystemInfo");

// Below the timeout of the health checks that call it.
const READY_TIMEOUT_MS = 2_000;

const ok = { status: "ok" } as const;

const json = <T extends z.ZodType>(schema: T) => ({
  200: { description: "OK", content: { "application/json": { schema } } },
  ...problemResponse,
});

/** The process is running. Must not depend on the database. */
export const handleLive = (c: Context) => c.json(ok, 200);

/** The database answers. */
export const handleReady = (db: Kysely<Database>) => async (c: Context) => {
  try {
    // A lost network leaves the query waiting, so the check needs its own limit.
    await Promise.race([
      sql`select 1`.execute(db),
      sleep(READY_TIMEOUT_MS, undefined, { ref: false }).then(() => {
        throw new Error("The database did not answer in time");
      }),
    ]);
  } catch (error) {
    logger.error({ err: error }, "Readiness check failed");
    throw new HTTPException(503, { message: "The database is not available." });
  }
  return c.json(ok, 200);
};

export function systemRoutes(environment: string, db: Kysely<Database>) {
  return createRouter()
    .openapi(
      createRoute({
        method: "get",
        path: "/",
        tags: ["system"],
        summary: "Name, version and environment",
        responses: json(SystemInfoSchema),
      }),
      (c) =>
        c.json({ ...ok, name: "OpenSchola API", version: packageJson.version, environment }, 200),
    )
    .openapi(
      createRoute({
        method: "get",
        path: "/health",
        tags: ["system"],
        summary: "The process is running",
        responses: json(StatusSchema),
      }),
      handleLive,
    )
    .openapi(
      createRoute({
        method: "get",
        path: "/health/ready",
        tags: ["system"],
        summary: "The database answers",
        responses: json(StatusSchema),
      }),
      handleReady(db),
    );
}
