# Hands-On Exercises — Learn By Doing (Windows edition)

Work through this top-to-bottom. Each exercise is small, has a clear **Goal**, a **Task**, and a **Verify** step so you know you did it right. Don't skip the verification — "type the command, see the expected output" is the whole point of learning by doing.

**Rules:**
1. If something errors, read the error message first. 90% of errors tell you exactly what's wrong.
2. After each exercise, write one sentence in a notebook: *"I just learned ___."*
3. Don't look at the **Hint / Solution** blocks until you've tried for 5–10 minutes.

**Estimated total time:** 8–15 hours spread over a week or two.

---

# PART 0 — Install the tools (Windows)

## Exercise 0.1 — Install Git for Windows

**Goal:** get the `git` command working in your terminal.

**Task:**
1. Download from <https://git-scm.com/download/win>.
2. Run the installer. Accept defaults. **Important:** on the "Adjusting your PATH environment" screen, pick "Git from the command line and also from 3rd-party software."
3. Open a new **PowerShell** window (Start menu → type "PowerShell").

**Verify:**
```powershell
git --version
```
Expected: `git version 2.x.x`.

---

## Exercise 0.2 — Install Node.js (LTS)

**Goal:** get `node` and `npm` commands working.

**Task:**
1. Download the LTS installer from <https://nodejs.org/en/download>.
2. Run it with defaults. Tick the "Automatically install necessary tools" box if offered.
3. **Close and reopen PowerShell** (so PATH refreshes).

**Verify:**
```powershell
node --version
npm --version
```
Expected: `v20.x.x` or higher, and npm `10.x.x` or higher.

---

## Exercise 0.3 — Install Docker Desktop

**Goal:** be able to run Linux containers on your Windows machine.

**Task:**
1. Download Docker Desktop from <https://www.docker.com/products/docker-desktop/>.
2. Run the installer. Accept defaults. When prompted, enable WSL2 (Windows Subsystem for Linux).
3. Restart your computer if the installer asks.
4. Launch Docker Desktop. Wait for the whale icon in the system tray to stop animating — that means the engine is running.

**Verify:**
```powershell
docker --version
docker compose version
docker run --rm hello-world
```
Expected: three successful outputs. The last one prints a "Hello from Docker!" message.

**Hint:** If `docker run` hangs, Docker Desktop isn't finished starting. Wait 60 seconds and retry.

---

## Exercise 0.4 — Install VS Code

**Goal:** a code editor that understands JavaScript.

**Task:**
1. Download from <https://code.visualstudio.com/>.
2. Install with defaults.
3. Open VS Code → Extensions (Ctrl+Shift+X) → install: **ESLint**, **Docker**, **GitLens**.

**Verify:** `code --version` prints a version number in PowerShell.

---

## Exercise 0.5 — Clone your repo

**Task:**
```powershell
cd $HOME
git clone https://github.com/Raja7380/job-queue-scraper.git
cd job-queue-scraper
code .
```

**Verify:** VS Code opens with the project, and you can see `src/`, `README.md`, `docker-compose.yml` in the file tree.

---

# PART 1 — Make it run (you should finish Part 1 in one sitting)

## Exercise 1.1 — Create your `.env` file

**Goal:** understand why `.env` exists.

**Task:**
```powershell
copy .env.example .env
```
Open `.env` in VS Code. Read every line — each one is an env var the app reads.

**Verify:** `.env` exists, it has `REDIS_URL`, `DATABASE_URL`, `PORT`, etc.

**Question to answer yourself:** why is `.env` in `.gitignore` but `.env.example` is not?

---

## Exercise 1.2 — Boot the whole stack

**Task:**
```powershell
docker compose up --build
```

Watch the output. You should see lines from five services: `redis`, `postgres`, `api`, `workers`, `scheduler`. Leave this terminal running.

**Verify:** in a **new** PowerShell window:
```powershell
curl http://localhost:3000/health
```
Expected: `{"ok":true}`.

**Troubleshoot:**
- If port 3000 is already in use → change `PORT` in `.env` to `3001` and restart with `docker compose up --build`.
- If Docker says "Cannot connect to the Docker daemon" → Docker Desktop isn't running yet.

---

## Exercise 1.3 — Install Node deps locally (for scripts)

**Task:** in the project folder, in a new terminal:
```powershell
npm install
```

**Verify:** `node_modules/` folder appears. `npm list --depth=0` shows your dependencies.

**Question to answer yourself:** why do we `npm install` locally when Docker already installed deps inside the container?

<details><summary>Answer</summary>
Because the helper scripts (<code>npm run sample</code>, <code>npm test</code>) run on your host machine, not inside Docker. The container has its own copy of <code>node_modules</code>.
</details>

---

## Exercise 1.4 — Submit your first batch

**Task:**
```powershell
npm run sample
```

Then:
```powershell
curl http://localhost:3000/batches/1
```

**Verify:** JSON output showing URLs with statuses `scraped` or `enriched`. Some URLs should be `failed`.

---

## Exercise 1.5 — Open the Bull Board UI

**Task:** in your browser, open <http://localhost:3000/admin/queues>.

**Verify:** you see three queues (`scrape`, `enrich`, `dead-letter`), each with numbers for `completed`, `failed`, `active`, `waiting`.

**Explore:**
- Click into `scrape` queue → "Completed" tab → click a job → inspect its data, logs, and timing.
- Click "Failed" tab → see the stack trace.

---

## Exercise 1.6 — Query the database directly

**Goal:** see that Postgres has actually persisted your results.

**Task:**
```powershell
docker compose exec postgres psql -U app app
```

You're now inside Postgres. Run:
```sql
\dt
SELECT id, name, total_urls FROM batches;
SELECT url, status, http_status FROM scrape_results;
SELECT * FROM dead_letters;
\q
```

**Verify:** you see your batch row and per-URL rows.

---

## Exercise 1.7 — Query Redis directly

**Task:**
```powershell
docker compose exec redis redis-cli
```

Inside redis-cli:
```
KEYS bull:*
LRANGE bull:scrape:wait 0 -1
ZRANGE bull:scrape:completed 0 10
exit
```

**Verify:** you see BullMQ-managed keys — that's what "a queue in Redis" actually looks like under the hood.

---

# PART 2 — Understand every file (read + predict)

For each file below, open it, then **before running anything**, predict what each piece does. Then verify by tweaking.

## Exercise 2.1 — Read `src/config.js`

**Task:** read it line by line. Answer:
1. What does `int(name, def)` do if `process.env[name]` is not set?
2. Where would you add a new env var called `MAX_BATCH_SIZE`?

**Verify:** add `MAX_BATCH_SIZE=100` to `.env` and a matching entry to `config.js`. Then `console.log(config)` at the top of `src/server.js` and restart to confirm you see your new value.

---

## Exercise 2.2 — Read `src/queues/index.js`

**Task:** answer:
1. What does `defaultJobOptions.attempts: 3` mean?
2. What's the difference between `removeOnComplete: { age: 3600 }` and `removeOnFail: { age: 86400 }`?
3. Why does the DLQ have `attempts: 1`?

<details><summary>Answers</summary>
1. Every job will be attempted up to 3 times before being marked failed.<br>
2. Completed jobs are kept for 1 hour; failed jobs for 24 hours (so you have longer to debug).<br>
3. DLQ entries should never retry — they're already the final state of a failed job.
</details>

---

## Exercise 2.3 — Read `src/workers/scrape.worker.js` and trace one job

**Task:** on paper or a notes file, draw the path of a single scrape job:
- What happens on success?
- What happens on retryable failure?
- What happens on non-retryable failure?
- What happens when attempts run out?

**Verify:** for each path, point to the exact line in the file.

---

## Exercise 2.4 — Read `src/server.js` and map endpoints

**Task:** list every endpoint and what it returns. For `POST /batches`, trace the flow: what DB rows are created, what queue jobs are added, what's returned to the client?

---

# PART 3 — Small modifications (your code starts running)

Create a new branch for each exercise:
```powershell
git checkout -b exercise/3.1-your-name
```
When done, commit and push:
```powershell
git add . ; git commit -m "ex 3.1: ..." ; git push -u origin HEAD
```
Open a PR on GitHub and merge it.

## Exercise 3.1 — Add a `GET /batches` endpoint (list all batches)

**Goal:** write your first Express route.

**Task:** in `src/server.js`, add:
```js
app.get("/batches", async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, name, total_urls, created_at FROM batches ORDER BY id DESC LIMIT 50"
    );
    res.json(rows);
  } catch (err) { next(err); }
});
```

Restart the API (`docker compose restart api`). Verify:
```powershell
curl http://localhost:3000/batches
```
Should return an array of batches.

---

## Exercise 3.2 — Lower the rate limit and observe

**Goal:** see a BullMQ limiter in action.

**Task:** in `.env`, change `SCRAPE_RATE_MAX=2` and `SCRAPE_RATE_DURATION_MS=1000`. Restart workers: `docker compose restart workers`. Submit a batch with 20 URLs using `npm run sample` (edit the script to add more URLs first).

**Verify:** in Bull Board, watch the `scrape` queue. Only 2 jobs active per second. You've just rate-limited yourself.

---

## Exercise 3.3 — Make the mock enrichment always succeed

**Goal:** understand where "random failure" lives.

**Task:** in `src/enrich.js`, delete or comment out the `if (Math.random() < 0.1) throw ...` block. Restart workers.

**Verify:** submit a batch. No enrich failures in Bull Board.

Now undo it. The flakiness is a teaching tool — you want it back on for future exercises.

---

## Exercise 3.4 — Add a new field: `favicon_url`

**Goal:** extend the schema and the scrape logic.

**Task:**
1. In `src/db.js`, add a column: `favicon_url TEXT` to `scrape_results`. (Use `ALTER TABLE ... ADD COLUMN IF NOT EXISTS favicon_url TEXT;` or wipe the DB with `docker compose down -v` and let `migrate()` recreate it.)
2. In `src/scrape.js`, extract a favicon — try `$('link[rel*="icon"]').attr("href")` and resolve it relative to the URL.
3. In `src/workers/scrape.worker.js`, pass `result.favicon` into the INSERT.

**Verify:** `curl localhost:3000/batches/1` → each result has a `favicon_url`.

---

## Exercise 3.5 — Add a `priority` field to batch creation

**Goal:** learn BullMQ priorities.

**Task:** accept `priority` in the POST body (integer 1–10, lower = higher priority). Pass it as `opts.priority` on the `addBulk` call.

Submit a normal batch, then while it's still processing, submit a priority-1 batch. Watch the priority batch jump the line in Bull Board.

---

## Exercise 3.6 — Add a `delay` option to batch creation

**Task:** accept `delaySeconds` in the POST body. Pass `opts: { delay: delaySeconds * 1000 }`.

**Verify:** submit with `delaySeconds: 30`. Bull Board shows the jobs in the `delayed` state for 30 seconds before moving to `waiting`.

---

# PART 4 — Bigger features

Each of these is a 1–3 hour mini-project.

## Exercise 4.1 — DLQ replay CLI

**Goal:** write a script that moves jobs out of the DLQ back into the original queue.

**Task:** create `scripts/replay-dlq.js`:
```js
import { deadLetterQueue, scrapeQueue, enrichQueue } from "../src/queues/index.js";

const QUEUES = { scrape: scrapeQueue, enrich: enrichQueue };

async function main() {
  const jobs = await deadLetterQueue.getJobs(["waiting", "completed"]);
  for (const j of jobs) {
    const target = QUEUES[j.data.queue];
    if (!target) continue;
    await target.add(j.data.name, j.data.data, { attempts: 3 });
    await j.remove();
    console.log(`replayed ${j.data.queue}:${j.data.name}`);
  }
  process.exit(0);
}
main();
```

Add to `package.json`: `"replay": "node scripts/replay-dlq.js"`.

**Verify:** submit a batch with a bad URL → wait for DLQ → run `npm run replay` → DLQ drains.

---

## Exercise 4.2 — `GET /batches/:id/stream` — live progress via Server-Sent Events

**Goal:** push updates to a browser without polling.

**Task:** add a streaming endpoint that polls the DB every second and writes the progress counts as SSE events. Then build a tiny HTML page that subscribes and displays a progress bar.

Starter skeleton:
```js
app.get("/batches/:id/stream", async (req, res) => {
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    "connection": "keep-alive",
  });
  const id = req.params.id;
  const timer = setInterval(async () => {
    const { rows } = await pool.query(
      "SELECT status, count(*) FROM scrape_results WHERE batch_id=$1 GROUP BY status",
      [id]
    );
    res.write(`data: ${JSON.stringify(rows)}\n\n`);
  }, 1000);
  req.on("close", () => clearInterval(timer));
});
```

**Verify:** `curl -N http://localhost:3000/batches/1/stream` — you should see a new JSON line every second.

---

## Exercise 4.3 — Flow: batch-level summary job

**Goal:** learn BullMQ **FlowProducer** (parent waits for all children).

**Task:** swap `scrapeQueue.addBulk` for a FlowProducer that creates one parent job `summarize-batch` with N `scrape` children. Each child triggers an enrich as today. When all children complete, the parent fires and writes a summary row to a new `batch_summaries` table.

Reference: <https://docs.bullmq.io/guide/flows>.

---

## Exercise 4.4 — Metrics with Prometheus + Grafana

**Goal:** production-style observability.

**Task:**
1. Add `prom-client` to dependencies.
2. In `src/server.js`, expose `GET /metrics` that returns Prometheus text format with counters (`jobs_completed_total`, `jobs_failed_total`, `dlq_size`).
3. Add a `prometheus` and `grafana` service to `docker-compose.yml`.
4. Build a Grafana dashboard showing throughput and failure rates.

---

## Exercise 4.5 — Frontend dashboard

**Goal:** consume your own API.

**Task:** create a `frontend/` folder with a tiny React app (or plain HTML + fetch) that:
- Lists all batches (`GET /batches`).
- Lets you click into one and see live per-URL status (`GET /batches/:id` polled every 2s, or the SSE from 4.2).
- Has a "Submit new batch" form (textarea of URLs → `POST /batches`).

Serve it via the same Express app as a static mount, or as its own container.

---

## Exercise 4.6 — Swap the mock enrichment for a real API

**Goal:** realistic external integration.

**Task:** sign up for any free API (OpenAI, Hugging Face, Anthropic, Google Natural Language) → set `ENRICHMENT_API_URL` and an auth token → make `src/enrich.js` call it when the env var is set.

**Verify:** you get real categories/entities in the `enrichment` column.

---

# PART 5 — Advanced

## Exercise 5.1 — Test worker behavior with a test Redis

Add an integration test that spins up a Redis container from inside the test (using `testcontainers` npm package), enqueues a known-bad job, and asserts it lands in the DLQ after exactly N attempts.

## Exercise 5.2 — Graceful shutdown

Currently `SIGTERM` kills workers mid-job. Make workers wait for their active jobs to complete before exiting. BullMQ supports this — read the docs on `Worker.close()`.

## Exercise 5.3 — Deduplicate by URL hash

Add a `url_hash` column (`sha256(url)`) and dedupe scrape jobs — if the same URL was scraped in the last 24h, skip it and re-use the cached result.

## Exercise 5.4 — Replace the queue with Temporal

Rewrite the pipeline as a Temporal workflow. Observe how much boilerplate disappears (retries/backoff/scheduling are built in) at the cost of a heavier dependency.

---

# How to know you're done

You can answer all of these without looking:

- [ ] Difference between Redis and Postgres — why both?
- [ ] What does `concurrency` control vs `limiter`?
- [ ] What's the difference between a failed job and a dead-lettered job?
- [ ] Why is `UNIQUE (batch_id, url)` important?
- [ ] What happens if the API process dies between accepting a batch and adding jobs to Redis?
- [ ] What happens if a worker crashes mid-job?
- [ ] How do you scale throughput horizontally?
- [ ] When would you choose a message queue (Kafka/SQS) over a job queue (BullMQ)?

---

# If you get stuck

1. Re-read the error from the top — Node errors usually point to the exact line.
2. `docker compose logs api` / `docker compose logs workers` — most bugs show up here.
3. `docker compose down -v && docker compose up --build` — nuclear reset if state gets weird.
4. Open an issue on the repo describing what you tried, what you expected, and what happened. Good issues make it easy for anyone (including future-you) to help.

**Happy building.** Do one exercise per sitting, actually type the commands (don't just read), and you'll know this stack cold within a couple of weeks.
