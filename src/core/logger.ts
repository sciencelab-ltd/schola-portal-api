import { tryGetContext } from "hono/context-storage";
import { pino } from "pino";
import type { AppEnv } from "./http.ts";

/** JSON lines on stdout. Lines written while a request is handled carry its request ID. */
export const logger = pino({
  level: "info",
  formatters: { level: (level) => ({ level }) },
  timestamp: pino.stdTimeFunctions.isoTime,
  base: null,
  mixin() {
    const requestId = tryGetContext<AppEnv>()?.get("requestId");
    return requestId ? { request_id: requestId } : {};
  },
});
