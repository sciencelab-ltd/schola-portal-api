// Print the OpenAPI document. `bun run openapi` writes it to openapi.json.
import { createApp } from "./app.ts";
import { loadConfig } from "./core/config.ts";
import { createDatabase } from "./db/database.ts";

// Nothing connects: the routes are only described.
const config = loadConfig({
  DATABASE_URL: "postgres://openapi.invalid/none",
  BETTER_AUTH_SECRET: "only-used-to-describe-the-routes",
  APP_URL: "http://localhost",
  ADMIN_URL: "http://localhost",
});
const document = createApp(config, createDatabase(config.DATABASE_URL)).getOpenAPI31Document({
  openapi: "3.1.0",
  // The version in the path. A release number would change this file on every release.
  info: { title: "OpenSchola API", version: "v1" },
});
console.log(JSON.stringify(document, null, 2));
