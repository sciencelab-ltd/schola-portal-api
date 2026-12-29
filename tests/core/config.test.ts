import { expect, test } from "vitest";
import { loadConfig } from "../../src/core/config.ts";
import { testEnv } from "../support.ts";

const production = {
  ...testEnv,
  ENVIRONMENT: "production",
  APP_URL: "https://app.example.invalid",
  ADMIN_URL: "https://admin.example.invalid",
  CF_ACCESS_TEAM_URL: "https://team.example.invalid",
  CF_ACCESS_AUD: "audience",
};

test("a complete production configuration is accepted", () => {
  expect(loadConfig(production)).toMatchObject({ ENVIRONMENT: "production", SERVER_PORT: 0 });
});

test.each([
  ["a missing database", { DATABASE_URL: undefined }, "DATABASE_URL"],
  ["a short secret", { BETTER_AUTH_SECRET: "hunter2" }, "BETTER_AUTH_SECRET"],
  ["a placeholder secret", { BETTER_AUTH_SECRET: `CHANGE_ME${"x".repeat(32)}` }, "placeholder"],
  ["no Cloudflare Access", { CF_ACCESS_AUD: "" }, "CF_ACCESS_AUD"],
  ["cookies over plain http", { APP_URL: "http://app.example.invalid" }, "APP_URL"],
])("production refuses %s", (_name, change, message) => {
  expect(() => loadConfig({ ...production, ...change })).toThrow(message);
});

test("the error names the setting but not its value", () => {
  expect(() => loadConfig({ ...production, BETTER_AUTH_SECRET: "hunter2" })).not.toThrow("hunter2");
});
