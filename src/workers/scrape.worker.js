import { Worker } from "bullmq";
import { connection } from "../queues/connection.js";
import { QUEUE_NAMES, enrichQueue, deadLetterQueue } from "../queues/index.js";
import { config } from "../config.js";
import { logger } from "../logger.js";
import { pool } from "../db.js";
import { scrape, ScrapeError } from "../scrape.js";

export function startScrapeWorker() {
  const worker = new Worker(
    QUEUE_NAMES.scrape,
    async (job) => {
      const { batchId, url } = job.data;
      await job.updateProgress(10);

      let result;
      try {
        result = await scrape(url);
      } catch (err) {
        // Mark non-retryable errors so BullMQ skips further attempts.
        if (err instanceof ScrapeError && !err.retryable) {
          await pool.query(
            `UPDATE scrape_results
               SET status='failed', error=$1, http_status=$2,
                   attempts=attempts+1, updated_at=now()
             WHERE batch_id=$3 AND url=$4`,
            [err.message, err.httpStatus ?? null, batchId, url],
          );
          err.name = "UnrecoverableError"; // BullMQ convention
          throw err;
        }
        throw err;
      }

      await job.updateProgress(60);

      await pool.query(
        `UPDATE scrape_results
           SET status='scraped', http_status=$1, title=$2, description=$3,
               word_count=$4, error=NULL, attempts=attempts+1, updated_at=now()
         WHERE batch_id=$5 AND url=$6`,
        [
          result.httpStatus,
          result.title,
          result.description,
          result.wordCount,
          batchId,
          url,
        ],
      );

      // Fan-out: schedule enrichment as a child job.
      await enrichQueue.add(
        "enrich",
        { batchId, url, scrapeResult: result },
        { attempts: config.enrich.maxAttempts },
      );

      await job.updateProgress(100);
      return { url, ...result };
    },
    {
      connection,
      concurrency: config.scrape.concurrency,
      limiter: {
        max: config.scrape.rateMax,
        duration: config.scrape.rateDurationMs,
      },
    },
  );

  worker.on("failed", async (job, err) => {
    if (!job) return;
    logger.warn(
      { jobId: job.id, attempt: job.attemptsMade, err: err.message },
      "scrape job failed",
    );
    // If we've exhausted attempts, copy to DLQ + mark the row failed.
    if (job.attemptsMade >= (job.opts.attempts ?? 1)) {
      await deadLetterQueue.add("dead", {
        queue: QUEUE_NAMES.scrape,
        name: job.name,
        data: job.data,
        failedReason: err.message,
        attemptsMade: job.attemptsMade,
      });
      await pool.query(
        `UPDATE scrape_results
           SET status='failed', error=$1, attempts=$2, updated_at=now()
         WHERE batch_id=$3 AND url=$4`,
        [err.message, job.attemptsMade, job.data.batchId, job.data.url],
      );
    }
  });

  worker.on("completed", (job) => {
    logger.debug({ jobId: job.id, url: job.data.url }, "scrape complete");
  });

  return worker;
}
