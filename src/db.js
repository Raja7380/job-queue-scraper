import pg from "pg";
import { config } from "./config.js";

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

export async function withClient(fn) {
  const client = await pool.connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS batches (
  id           BIGSERIAL PRIMARY KEY,
  name         TEXT NOT NULL,
  total_urls   INTEGER NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS scrape_results (
  id           BIGSERIAL PRIMARY KEY,
  batch_id     BIGINT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  url          TEXT NOT NULL,
  status       TEXT NOT NULL,               -- pending | scraped | enriched | failed
  http_status  INTEGER,
  title        TEXT,
  description  TEXT,
  word_count   INTEGER,
  enrichment   JSONB,
  error        TEXT,
  attempts     INTEGER NOT NULL DEFAULT 0,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (batch_id, url)
);

CREATE INDEX IF NOT EXISTS scrape_results_batch_status_idx
  ON scrape_results (batch_id, status);

CREATE TABLE IF NOT EXISTS dead_letters (
  id           BIGSERIAL PRIMARY KEY,
  queue        TEXT NOT NULL,
  job_name     TEXT NOT NULL,
  data         JSONB NOT NULL,
  failed_reason TEXT,
  attempts_made INTEGER,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

export async function migrate() {
  await pool.query(SCHEMA_SQL);
}
