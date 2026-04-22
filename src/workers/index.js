import { migrate } from "../db.js";
import { logger } from "../logger.js";
import { startScrapeWorker } from "./scrape.worker.js";
import { startEnrichWorker } from "./enrich.worker.js";
import { closeAll } from "../queues/index.js";

async function main() {
  await migrate();
  const workers = [startScrapeWorker(), startEnrichWorker()];
  logger.info("workers started (scrape + enrich)");

  const shutdown = async (signal) => {
    logger.info({ signal }, "shutting down workers");
    await Promise.all(workers.map((w) => w.close()));
    await closeAll();
    process.exit(0);
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  logger.error({ err }, "workers crashed");
  process.exit(1);
});
