import { tryGetContext } from "hono/context-storage";
import { pino } from "pino";
import type { AppEnv } from "./http.ts";

/**
 * PostgreSQL quotes the refused value in the message of a data error (class 22), such as
 * `invalid input syntax for type uuid: "..."`. The stack repeats the message.
 */
function withoutValues(error: Error) {
  const logged = pino.stdSerializers.err(error);
  const { code } = error as { code?: unknown };
  if (typeof code === "string" && code.startsWith("22")) {
    const message = error.message.replace(/".*"/s, '"..."');
    logged.stack = logged.stack.replace(error.message, () => message);
    logged.message = message;
  }
  return logged;
}

/** JSON lines on stdout. Lines written while a request is handled carry its request ID. */
export const logger = pino({
  level: "info",
  formatters: { level: (level) => ({ level }) },
  timestamp: pino.stdTimeFunctions.isoTime,
  base: null,
  serializers: { err: withoutValues },
  // PostgreSQL puts the values of the refused row and of the parameters here.
  redact: { paths: ["err.detail", "err.where"], remove: true },
  mixin() {
    const requestId = tryGetContext<AppEnv>()?.get("requestId");
    return requestId ? { request_id: requestId } : {};
  },
});
