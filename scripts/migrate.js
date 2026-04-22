import { migrate, pool } from "../src/db.js";
import { logger } from "../src/logger.js";

migrate()
  .then(() => {
    logger.info("migrated");
    return pool.end();
  })
  .catch((err) => {
    logger.error({ err }, "migration failed");
    process.exit(1);
  });
