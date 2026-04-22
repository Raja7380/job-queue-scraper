import express from "express";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter.js";
import { ExpressAdapter } from "@bull-board/express";
import {
  scrapeQueue,
  enrichQueue,
  deadLetterQueue,
} from "./queues/index.js";
import { pool, migrate } from "./db.js";
import { config } from "./config.js";
import { logger } from "./logger.js";

export async function buildApp() {
  await migrate();

  const app = express();
  app.use(express.json({ limit: "1mb" }));

  // --- Bull Board UI for queue introspection ---
  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath("/admin/queues");
  createBullBoard({
    queues: [
      new BullMQAdapter(scrapeQueue),
      new BullMQAdapter(enrichQueue),
      new BullMQAdapter(deadLetterQueue),
    ],
    serverAdapter,
  });
  app.use("/admin/queues", serverAdapter.getRouter());

  app.get("/health", (_req, res) => res.json({ ok: true }));

  // Enqueue a batch of URLs.
  app.post("/batches", async (req, res, next) => {
    try {
      const { name = "batch", urls } = req.body ?? {};
      if (!Array.isArray(urls) || urls.length === 0) {
        return res.status(400).json({ error: "urls must be a non-empty array" });
      }
      const { rows } = await pool.query(
        `INSERT INTO batches (name, total_urls) VALUES ($1, $2) RETURNING id`,
        [name, urls.length],
      );
      const batchId = rows[0].id;

      // Pre-create result rows so progress queries work even before workers pick jobs up.
      const values = urls.map((_, i) => `($1, $${i + 2}, 'pending')`).join(", ");
      await pool.query(
        `INSERT INTO scrape_results (batch_id, url, status)
           VALUES ${values}
           ON CONFLICT (batch_id, url) DO NOTHING`,
        [batchId, ...urls],
      );

      // Enqueue one scrape job per URL as a bulk add (efficient fan-out).
      await scrapeQueue.addBulk(
        urls.map((url) => ({
          name: "scrape",
          data: { batchId, url },
          opts: { attempts: config.scrape.maxAttempts },
        })),
      );

      res.status(202).json({ batchId, count: urls.length });
    } catch (err) {
      next(err);
    }
  });

  // Query batch progress + per-URL results.
  app.get("/batches/:id", async (req, res, next) => {
    try {
      const batchId = Number(req.params.id);
      if (!Number.isInteger(batchId)) {
        return res.status(400).json({ error: "invalid id" });
      }
      const batch = await pool.query(`SELECT * FROM batches WHERE id=$1`, [batchId]);
      if (batch.rows.length === 0) return res.status(404).json({ error: "not found" });

      const counts = await pool.query(
        `SELECT status, COUNT(*)::int AS n
           FROM scrape_results WHERE batch_id=$1 GROUP BY status`,
        [batchId],
      );
      const byStatus = Object.fromEntries(counts.rows.map((r) => [r.status, r.n]));

      const results = await pool.query(
        `SELECT url, status, http_status, title, description,
                word_count, enrichment, error, attempts
           FROM scrape_results WHERE batch_id=$1 ORDER BY url`,
        [batchId],
      );

      res.json({
        batch: batch.rows[0],
        progress: {
          total: batch.rows[0].total_urls,
          ...byStatus,
        },
        results: results.rows,
      });
    } catch (err) {
      next(err);
    }
  });

  // Inspect the dead-letter queue from the API.
  app.get("/dead-letters", async (_req, res, next) => {
    try {
      const jobs = await deadLetterQueue.getJobs(["completed", "waiting", "failed"], 0, 100);
      res.json(
        jobs.map((j) => ({
          id: j.id,
          name: j.name,
          data: j.data,
          timestamp: j.timestamp,
        })),
      );
    } catch (err) {
      next(err);
    }
  });

  app.use((err, _req, res, _next) => {
    logger.error({ err }, "request failed");
    res.status(500).json({ error: err.message });
  });

  return app;
}

async function main() {
  const app = await buildApp();
  app.listen(config.port, () => {
    logger.info(`API listening on :${config.port}`);
    logger.info(`Bull Board: http://localhost:${config.port}/admin/queues`);
  });
}

// Only run when executed directly (not when imported by tests).
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    logger.error({ err }, "server crashed");
    process.exit(1);
  });
}
