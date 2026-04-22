import { scrapeQueue } from "./queues/index.js";
import { pool, migrate } from "./db.js";
import { config } from "./config.js";
import { logger } from "./logger.js";

// Scheduled job: every `RESCRAPE_CRON`, re-enqueue all URLs from the most
// recent batch. Demonstrates BullMQ repeatable jobs. In a real project you'd
// pick which batches to re-run based on business logic.
async function main() {
  await migrate();

  const jobName = "rescrape-latest-batch";
  await scrapeQueue.add(
    jobName,
    { trigger: "cron" },
    {
      repeat: { pattern: config.rescrapeCron },
      jobId: jobName, // stable id - replaces existing repeat config
    },
  );
  logger.info({ cron: config.rescrapeCron }, "scheduled re-scrape job");

  // This process stays alive and also performs the fan-out whenever the
  // repeatable job fires. We listen on the queue and react to it.
  // Simpler alternative: just let a worker handle it. Here we keep the logic
  // in the scheduler so the cron-triggered job immediately expands into many
  // per-url scrape jobs (the normal scrape worker then processes them).
  const { Worker } = await import("bullmq");
  const { connection } = await import("./queues/connection.js");
  new Worker(
    "scrape",
    async (job) => {
      if (job.name !== jobName) return; // normal scrape jobs handled elsewhere
      const { rows } = await pool.query(
        `SELECT id FROM batches ORDER BY id DESC LIMIT 1`,
      );
      if (rows.length === 0) {
        logger.info("no batches to re-scrape yet");
        return;
      }
      const batchId = rows[0].id;
      const urls = await pool.query(
        `SELECT url FROM scrape_results WHERE batch_id=$1`,
        [batchId],
      );
      await scrapeQueue.addBulk(
        urls.rows.map((r) => ({
          name: "scrape",
          data: { batchId, url: r.url },
          opts: { attempts: config.scrape.maxAttempts },
        })),
      );
      logger.info(
        { batchId, enqueued: urls.rows.length },
        "re-scrape fan-out complete",
      );
    },
    { connection, concurrency: 1 },
  );
}

main().catch((err) => {
  logger.error({ err }, "scheduler crashed");
  process.exit(1);
});
