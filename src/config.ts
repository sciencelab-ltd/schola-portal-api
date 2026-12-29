import { z } from "zod";

const origin = z.url({ protocol: /^https?$/ }).transform((value) => new URL(value).origin);

const schema = z
  .object({
    ENVIRONMENT: z.enum(["development", "staging", "production"]).default("development"),
    LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).default("info"),
    SERVER_PORT: z.coerce.number().int().min(0).max(65535).default(1114),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    BETTER_AUTH_SECRET: z.string().min(32),
    APP_URL: origin,
    ADMIN_URL: origin,
    // For example https://<team>.cloudflareaccess.com. Without both, every admin request is refused.
    CF_ACCESS_TEAM_URL: origin.optional(),
    CF_ACCESS_AUD: z.string().min(1).optional(),
  })
  .superRefine((config, ctx) => {
    if (config.ENVIRONMENT === "development") return;
    for (const key of ["APP_URL", "ADMIN_URL", "CF_ACCESS_TEAM_URL"] as const) {
      if (!config[key]?.startsWith("https://")) {
        ctx.addIssue({ code: "custom", path: [key], message: "must be an https URL" });
      }
    }
    if (!config.CF_ACCESS_AUD) {
      ctx.addIssue({ code: "custom", path: ["CF_ACCESS_AUD"], message: "is required" });
    }
    for (const key of ["DATABASE_URL", "BETTER_AUTH_SECRET", "CF_ACCESS_AUD"] as const) {
      if (config[key]?.includes("CHANGE_ME")) {
        ctx.addIssue({ code: "custom", path: [key], message: "still holds the placeholder" });
      }
    }
  });

export type Config = z.output<typeof schema>;

/** Read the settings, or fail with the names of the invalid ones. Values stay out of the message. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  // Compose passes an unset variable as an empty string.
  const present = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const result = schema.safeParse(present);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid configuration\n${problems.join("\n")}`);
}
