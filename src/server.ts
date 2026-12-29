import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { PgBoss } from "pg-boss";
import { createApp } from "./app.ts";
import type { Config } from "./core/config.ts";
import { logger } from "./core/logger.ts";
import { assertRestrictedRole, createDatabase } from "./db/database.ts";
import { assertMigrated } from "./db/migrate.ts";

// Together below the stop_grace_period in compose.yml, after which Docker kills the process.
const REQUEST_GRACE_MS = 10_000;
const JOB_GRACE_MS = 15_000;

/** Start the API and the job workers in this process. */
export async function start(config: Config) {
  const db = createDatabase(config.DATABASE_URL);
  const boss = new PgBoss({
    connectionString: config.DATABASE_URL,
    application_name: "schola-portal-api-jobs",
    max: 5,
  });
  boss.on("error", (error) => logger.error({ err: error }, "Job queue error"));

  try {
    await assertRestrictedRole(db);
    await assertMigrated(db);
    await boss.start();
  } catch (error) {
    await db.destroy();
    throw error;
  }

  const server = await new Promise<Server>((resolve, reject) => {
    const listening = serve({
      fetch: createApp(config, db).fetch,
      port: config.SERVER_PORT,
    }) as Server;
    listening.once("listening", () => resolve(listening));
    listening.once("error", reject);
  });
  const { port } = server.address() as AddressInfo;
  logger.info({ port, environment: config.ENVIRONMENT }, "API started");

  /** Finish running requests, then running jobs, then disconnect. */
  async function stop(): Promise<void> {
    logger.info("API stopping");
    // Keep-alive connections become idle again after their last response, and would then stay open.
    const drain = setInterval(() => server.closeIdleConnections(), 100);
    const force = setTimeout(() => server.closeAllConnections(), REQUEST_GRACE_MS);
    await new Promise((resolve) => server.close(resolve));
    clearInterval(drain);
    clearTimeout(force);
    await boss.stop({ timeout: JOB_GRACE_MS });
    await db.destroy();
    logger.info("API stopped");
  }

  return { boss, port, stop };
}
