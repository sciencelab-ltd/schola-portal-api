import { loadConfig } from "./core/config.ts";
import { logger } from "./core/logger.ts";
import { start } from "./server.ts";

try {
  const config = loadConfig(process.env);
  logger.level = config.LOG_LEVEL;
  const { stop } = await start(config);
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      stop().then(
        () => process.exit(0),
        (error) => {
          logger.fatal({ err: error }, "Shutdown failed");
          process.exit(1);
        },
      );
    });
  }
} catch (error) {
  logger.fatal({ err: error }, "The API could not start");
  process.exit(1);
}
