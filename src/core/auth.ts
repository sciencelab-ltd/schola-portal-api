import { randomUUID } from "node:crypto";
import { type BetterAuthOptions, betterAuth } from "better-auth";
import { username } from "better-auth/plugins";
import type { Kysely, Transaction } from "kysely";
import type { Database } from "../db/database.ts";
import type { Config } from "./config.ts";
import { logger } from "./logger.ts";

function authOptions(db: Kysely<Database>, config: Config) {
  return {
    appName: "OpenSchola",
    baseURL: config.APP_URL,
    basePath: "/api/auth",
    trustedOrigins: [config.ADMIN_URL],
    secret: config.BETTER_AUTH_SECRET,
    database: { db, type: "postgres" },
    // People join by invitation only, see createAccount.
    emailAndPassword: { enabled: true, disableSignUp: true },
    plugins: [username()],
    disabledPaths: [
      // Both tell anyone whether a username exists, sign-up even when it is disabled.
      "/is-username-available",
      "/sign-up/email",
      // Lets a student replace the assigned username, and set any name or image.
      "/update-user",
    ],
    rateLimit: { enabled: config.ENVIRONMENT !== "development" },
    logger: {
      log: (level, message, ...args) => {
        // Better Auth sometimes passes the error in place of the message.
        const err = [message, ...args].find((arg: unknown) => arg instanceof Error);
        // After the colon comes what the browser sent, such as a callback URL with a token.
        logger[level]({ err, source: "better-auth" }, String(message).split(":", 1)[0]);
      },
    },
    advanced: {
      database: { generateId: "uuid" },
      // Set by Cloudflare. Trustworthy because only the tunnel can reach this server.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
  } satisfies BetterAuthOptions;
}

export function createAuth(db: Kysely<Database>, config: Config) {
  return betterAuth(authOptions(db, config));
}

export type Auth = ReturnType<typeof createAuth>;

/**
 * Create an account without a real email address, inside the caller's transaction, so an
 * invitation and the account it creates are saved together. Never expose this without an invitation.
 */
export async function createAccount(
  trx: Transaction<Database>,
  config: Config,
  account: { username: string; password: string },
): Promise<string> {
  const options = authOptions(trx, config);
  const auth = betterAuth({
    ...options,
    emailAndPassword: { enabled: true, autoSignIn: false },
    // The check opens its own connection, which a transaction cannot do.
    advanced: {
      ...options.advanced,
      database: { ...options.advanced.database, validateSchema: false },
    },
  });
  const { user } = await auth.api.signUpEmail({
    body: {
      ...account,
      name: account.username,
      // Better Auth requires an address. The .invalid domain can never receive mail (RFC 2606).
      email: `${randomUUID()}@student.invalid`,
    },
  });
  return user.id;
}
