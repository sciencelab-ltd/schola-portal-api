import type { MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { createRemoteJWKSet, errors, jwtVerify } from "jose";
import type { Config } from "./config.ts";
import { logger } from "./logger.ts";

/**
 * Accept only requests that passed Cloudflare Access. The app host routes `/api/*` to this
 * server without Access in front, so the token must be checked here.
 * It proves who passed Access, not what they may do: admin routes still check the role.
 */
export function requireAccess(config: Config): MiddlewareHandler {
  const { CF_ACCESS_TEAM_URL: issuer, CF_ACCESS_AUD: audience } = config;
  const keys = issuer && createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));

  return async (c, next) => {
    const token = c.req.header("Cf-Access-Jwt-Assertion");
    if (!token || !keys || !audience) {
      throw new HTTPException(401, { message: "Cloudflare Access is required." });
    }
    try {
      await jwtVerify(token, keys, {
        issuer,
        audience,
        algorithms: ["RS256"],
        requiredClaims: ["exp"],
      });
    } catch (error) {
      // Also covers unreachable Cloudflare keys: without them no token can be trusted.
      const reason = error instanceof errors.JOSEError ? error.code : String(error);
      logger.warn({ reason }, "Cloudflare Access token refused");
      throw new HTTPException(401, { message: "Cloudflare Access is required." });
    }
    await next();
  };
}
