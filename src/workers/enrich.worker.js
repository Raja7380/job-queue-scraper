import { Worker } from "bullmq";
import { connection } from "../queues/connection.js";
import { QUEUE_NAMES, deadLetterQueue } from "../queues/index.js";
import { config } from "../config.js";
import { logger } from "../logger.js";
import { pool } from "../db.js";
import { enrich } from "../enrich.js";

export function startEnrichWorker() {
  const worker = new Worker(
    QUEUE_NAMES.enrich,
    async (job) => {
      const { batchId, url, scrapeResult } = job.data;
      await job.updateProgress(20);
      const enrichment = await enrich(scrapeResult);
      await job.updateProgress(80);

      await pool.query(
        `UPDATE scrape_results
           SET status='enriched', enrichment=$1, updated_at=now()
         WHERE batch_id=$2 AND url=$3`,
        [enrichment, batchId, url],
      );

      return enrichment;
    },
    {
      connection,
      concurrency: config.enrich.concurrency,
    },
  );

  worker.on("failed", async (job, err) => {
    if (!job) return;
    logger.warn(
      { jobId: job.id, attempt: job.attemptsMade, err: err.message },
      "enrich job failed",
    );
    if (job.attemptsMade >= (job.opts.attempts ?? 1)) {
      await deadLetterQueue.add("dead", {
        queue: QUEUE_NAMES.enrich,
        name: job.name,
        data: job.data,
        failedReason: err.message,
        attemptsMade: job.attemptsMade,
      });
      await pool.query(
        `UPDATE scrape_results
           SET status='failed', error=$1, updated_at=now()
         WHERE batch_id=$2 AND url=$3`,
        [err.message, job.data.batchId, job.data.url],
      );
    }
  });

  return worker;
}
