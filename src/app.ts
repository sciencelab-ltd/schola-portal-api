import { bodyLimit } from "hono/body-limit";
import { contextStorage } from "hono/context-storage";
import { csrf } from "hono/csrf";
import { requestId } from "hono/request-id";
import type { Kysely } from "kysely";
import { requireAccess } from "./core/access.ts";
import { createAuth } from "./core/auth.ts";
import type { Config } from "./core/config.ts";
import { createRouter, handleError, handleNotFound } from "./core/http.ts";
import { logger } from "./core/logger.ts";
import { handleLive, handleReady, systemRoutes } from "./core/system.ts";
import type { Database } from "./db/database.ts";

export function createApp(config: Config, db: Kysely<Database>) {
  const app = createRouter();
  const auth = createAuth(db, config);

  app.onError(handleError);
  app.notFound(handleNotFound);

  app.use(requestId({ headerName: "X-Request-ID" }), contextStorage());
  app.use(async (c, next) => {
    const start = performance.now();
    await next();
    // Again, because Better Auth returns a complete response without the header.
    c.header("X-Request-ID", c.get("requestId"));
    const duration_ms = Math.round(performance.now() - start);
    // The path only: a query string can hold what the user searched for.
    const { method, path } = c.req;
    logger.info({ method, path, status: c.res.status, duration_ms }, "Request");
  });
  app.use(bodyLimit({ maxSize: 1024 * 1024 }));
  // The other subdomains count as the same site, so SameSite cookies alone do not stop them.
  app.use(csrf({ origin: [config.APP_URL, config.ADMIN_URL] }));

  // Better Auth answers with its own error shape, which its client library expects.
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  app.use("/api/v1/admin/*", requireAccess(config));
  app.route("/api/v1", systemRoutes(config.ENVIRONMENT, db));

  // Probes inside the Docker network. The tunnel only forwards /api/*.
  app.get("/health", handleLive);
  app.get("/ready", handleReady(db));

  return app;
}
