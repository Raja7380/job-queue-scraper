import axios from "axios";
import { config } from "./config.js";

// If ENRICHMENT_API_URL is set we call it, otherwise use a built-in mock so the
// project works end-to-end without any external dependencies. The mock adds
// simple heuristics on top of the scraped text.
export async function enrich(scrapeResult) {
  if (config.enrichmentApiUrl) {
    const res = await axios.post(config.enrichmentApiUrl, scrapeResult, {
      timeout: 10_000,
    });
    return res.data;
  }

  // Occasionally simulate a transient failure so the retry/DLQ behavior is
  // observable in the Bull Board UI. ~10% failure rate.
  if (Math.random() < 0.1) {
    const err = new Error("mock enrichment transient failure");
    err.retryable = true;
    throw err;
  }

  const { title = "", description = "", textSample = "" } = scrapeResult;
  const haystack = `${title} ${description} ${textSample}`.toLowerCase();

  const categories = [];
  const rules = [
    ["news", ["news", "breaking", "report"]],
    ["tech", ["software", "developer", "javascript", "node", "api", "cloud"]],
    ["shop", ["buy", "price", "cart", "checkout", "shipping"]],
    ["docs", ["documentation", "guide", "reference", "tutorial"]],
  ];
  for (const [cat, words] of rules) {
    if (words.some((w) => haystack.includes(w))) categories.push(cat);
  }

  return {
    source: "mock",
    categories: categories.length ? categories : ["uncategorized"],
    sentiment: estimateSentiment(haystack),
    enrichedAt: new Date().toISOString(),
  };
}

function estimateSentiment(text) {
  const pos = ["great", "best", "love", "amazing", "excellent", "good"];
  const neg = ["bad", "worst", "hate", "terrible", "awful", "broken"];
  let score = 0;
  for (const w of pos) if (text.includes(w)) score += 1;
  for (const w of neg) if (text.includes(w)) score -= 1;
  if (score > 0) return "positive";
  if (score < 0) return "negative";
  return "neutral";
}
