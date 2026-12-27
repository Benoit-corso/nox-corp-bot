import { loadConfig } from "../config.ts";
import { Logger } from "../logger.ts";
import { PostgresStore } from "./postgres_store.ts";

if (import.meta.main) {
  const config = loadConfig();
  const logger = new Logger("db:migrate", config.logLevel);
  const store = new PostgresStore(config.databaseUrl);
  try {
    await store.migrate();
    logger.info("PostgreSQL schema migrations applied successfully.");
  } finally {
    await store.close();
  }
}
