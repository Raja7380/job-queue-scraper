import { test } from "node:test";
import assert from "node:assert/strict";

// Pure-function tests that don't need Redis or Postgres.
// Keeps CI fast and hermetic.

test("config loads defaults", async () => {
  const { config } = await import("../src/config.js");
  assert.equal(typeof config.redisUrl, "string");
  assert.ok(config.scrape.concurrency >= 1);
  assert.ok(config.enrich.concurrency >= 1);
  assert.ok(config.scrape.maxAttempts >= 1);
});

test("ScrapeError carries metadata", async () => {
  const { ScrapeError } = await import("../src/scrape.js");
  const e = new ScrapeError("boom", { retryable: false, httpStatus: 404 });
  assert.equal(e.retryable, false);
  assert.equal(e.httpStatus, 404);
});

test("enrich mock produces categories + sentiment", async () => {
  const { enrich } = await import("../src/enrich.js");
  // Force deterministic path: retry until we dodge the ~10% mock failure.
  let result;
  for (let i = 0; i < 20; i++) {
    try {
      result = await enrich({
        title: "Great developer tutorial",
        description: "A guide to the Node.js API",
        textSample: "software developer documentation",
      });
      break;
    } catch {
      // mock transient failure - retry
    }
  }
  assert.ok(result, "mock enrich should succeed within 20 attempts");
  assert.ok(Array.isArray(result.categories));
  assert.ok(result.categories.length > 0);
  assert.ok(["positive", "negative", "neutral"].includes(result.sentiment));
});
