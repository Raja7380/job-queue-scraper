import "dotenv/config";

function int(name, def) {
  const raw = process.env[name];
  if (raw == null || raw === "") return def;
  const n = Number(raw);
  if (Number.isNaN(n)) throw new Error(`Env ${name} must be a number, got ${raw}`);
  return n;
}

export const config = {
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
  databaseUrl: process.env.DATABASE_URL || "postgres://app:app@localhost:5432/app",
  port: int("PORT", 3000),
  logLevel: process.env.LOG_LEVEL || "info",

  scrape: {
    concurrency: int("SCRAPE_CONCURRENCY", 5),
    rateMax: int("SCRAPE_RATE_MAX", 20),
    rateDurationMs: int("SCRAPE_RATE_DURATION_MS", 1000),
    maxAttempts: int("SCRAPE_MAX_ATTEMPTS", 4),
  },
  enrich: {
    concurrency: int("ENRICH_CONCURRENCY", 10),
    maxAttempts: int("ENRICH_MAX_ATTEMPTS", 3),
  },

  rescrapeCron: process.env.RESCRAPE_CRON || "0 3 * * *",
  enrichmentApiUrl: process.env.ENRICHMENT_API_URL || "",
};
