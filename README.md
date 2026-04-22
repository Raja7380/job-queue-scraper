# job-queue-scraper

A small, production-shaped project to learn **job queues and batch processing** in Node.js with **BullMQ + Redis**.

You submit a batch of URLs, the system **fans out** one queue job per URL, scrapes each page, then **chains** a second "enrich" job per URL. Along the way it exercises every important job-queue concept so you can see them in action.

---

## What you'll learn (mapped to code)

| Concept | Where it lives |
| --- | --- |
| Producers vs consumers (queue + worker split) | `src/queues/index.js`, `src/workers/*.worker.js` |
| Bulk enqueue / fan-out | `src/server.js` → `scrapeQueue.addBulk(...)` |
| Job chaining (scrape → enrich) | `src/workers/scrape.worker.js` → `enrichQueue.add(...)` |
| Retries + exponential backoff | `src/queues/index.js` `defaultJobOptions` |
| Non-retryable errors (`UnrecoverableError`) | `src/workers/scrape.worker.js` |
| Dead-letter queue (DLQ) | `deadLetterQueue` in `src/queues/index.js`, written on `failed` |
| Rate limiting | `limiter` option in `scrape.worker.js` |
| Concurrency control | `concurrency` option in both workers |
| Progress reporting | `job.updateProgress(...)` |
| Scheduled / repeatable jobs (cron) | `src/scheduler.js` |
| Observability UI | [Bull Board](https://github.com/felixmosh/bull-board) at `/admin/queues` |
| Idempotency via unique rows | `UNIQUE (batch_id, url)` in `src/db.js` |

---

## Architecture

```
            ┌─────────────┐      POST /batches        ┌──────────────┐
   client ─▶│   Express   │──── addBulk(N jobs) ────▶│ scrape queue │
            │  (src/…)    │                          └──────┬───────┘
            └─────────────┘                                 │
                 ▲                                          ▼
                 │                                  ┌──────────────┐
        GET /batches/:id                            │ scrape worker│
                 │                                  └──────┬───────┘
                 │                                         │ success
                 │                                         ▼
                 │                                  ┌──────────────┐
                 │                                  │ enrich queue │
                 │                                  └──────┬───────┘
                 │                                         ▼
                 │                                  ┌──────────────┐
                 │                                  │ enrich worker│
                 │                                  └──────┬───────┘
                 │                                         ▼
                 │                                 ┌──────────────┐
                 └──────── Postgres ◀──────────────│ scrape_results│
                                                   └──────────────┘
   failures after N attempts ───▶ dead-letter queue + dead_letters table
   every day (cron) ────▶ scheduler re-enqueues the latest batch
```

---

## Quick start (Docker)

```bash
cp .env.example .env
docker compose up --build
```

This starts Redis, Postgres, the API (`http://localhost:3000`), the workers, and the scheduler.

Submit a sample batch:

```bash
curl -s -XPOST http://localhost:3000/batches \
  -H 'content-type: application/json' \
  -d '{"name":"demo","urls":["https://example.com","https://httpbin.org/html","https://httpbin.org/status/500","https://httpbin.org/status/404"]}'
```

Watch the queues live: <http://localhost:3000/admin/queues>

Poll progress:

```bash
curl -s http://localhost:3000/batches/1 | jq
```

Inspect the dead-letter queue (jobs that exhausted retries):

```bash
curl -s http://localhost:3000/dead-letters | jq
```

Shortcut (runs `scripts/enqueue-sample.js` which exercises all failure modes):

```bash
npm run sample
```

---

## Run without Docker

Requires local Redis + Postgres.

```bash
npm install
cp .env.example .env          # tweak REDIS_URL / DATABASE_URL if needed
npm run migrate               # create tables

# three terminals:
npm run start:api             # Express API
npm run start:workers         # scrape + enrich workers
npm run start:scheduler       # repeatable re-scrape job
```

---

## API

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/batches` | Body: `{ "name": "...", "urls": ["..."] }`. Returns `{ batchId, count }`. |
| `GET`  | `/batches/:id` | Current counts per status + per-URL rows. |
| `GET`  | `/dead-letters` | Jobs that landed in the DLQ. |
| `GET`  | `/health` | Liveness. |
| `*`    | `/admin/queues` | Bull Board UI. |

`scrape_results.status` transitions: `pending → scraped → enriched` (or `failed`).

---

## Things to try to deepen your learning

1. **Break the rate limiter.** Lower `SCRAPE_RATE_MAX=2` and submit 50 URLs — watch throughput get capped in Bull Board.
2. **Force retries.** Add `https://httpbin.org/status/503` to a batch and watch attempts climb with exponential backoff.
3. **Force a DLQ entry.** `https://httpbin.org/status/500` always 500s — after `SCRAPE_MAX_ATTEMPTS` it moves to the dead-letter queue.
4. **Non-retryable path.** `https://httpbin.org/status/404` fails immediately (no retries) because `ScrapeError.retryable=false`.
5. **Scale out workers.** `docker compose up --scale workers=3` — BullMQ distributes jobs across them automatically.
6. **Priorities.** Pass `opts: { priority: 1 }` on `addBulk` for a "fast lane" batch.
7. **Delayed jobs.** Pass `opts: { delay: 10_000 }` and watch the `delayed` state in Bull Board.
8. **Repeatable jobs.** Change `RESCRAPE_CRON` to `*/1 * * * *` and watch the scheduler trigger every minute.
9. **Idempotency.** Submit the same batch twice — thanks to `UNIQUE (batch_id, url)` rows aren't duplicated.

---

## Project layout

```
src/
  config.js              env parsing
  logger.js              pino logger
  db.js                  pg pool + schema + migrate()
  scrape.js              pure scrape/parse fn (+ ScrapeError)
  enrich.js              pure enrich fn (mock or real HTTP)
  queues/
    connection.js        shared ioredis connection (BullMQ-compatible)
    index.js             scrape / enrich / dead-letter queues
  workers/
    scrape.worker.js     scrape queue consumer
    enrich.worker.js     enrich queue consumer
    index.js             boot both workers
  server.js              Express API + Bull Board
  scheduler.js           cron re-enqueue
scripts/
  enqueue-sample.js      CLI: submit a demo batch
  migrate.js             CLI: run db migration
test/
  smoke.test.js          pure-fn unit tests (no Redis/Postgres needed)
```

---

## Further reading

- BullMQ docs: <https://docs.bullmq.io>
- "What I learnt building a queue" patterns: rate limit, DLQ, priority, repeatable, flows.
- Temporal.io — a more powerful alternative once you outgrow plain queues.
