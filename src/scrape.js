import axios from "axios";
import * as cheerio from "cheerio";

export class ScrapeError extends Error {
  constructor(message, { retryable = true, httpStatus } = {}) {
    super(message);
    this.retryable = retryable;
    this.httpStatus = httpStatus;
  }
}

export async function scrape(url) {
  let res;
  try {
    res = await axios.get(url, {
      timeout: 10_000,
      maxRedirects: 5,
      headers: { "user-agent": "job-queue-scraper/0.1 (+learning)" },
      validateStatus: () => true,
    });
  } catch (err) {
    // Network failures are retryable by default.
    throw new ScrapeError(`network error: ${err.message}`, { retryable: true });
  }

  if (res.status >= 500) {
    throw new ScrapeError(`upstream ${res.status}`, {
      retryable: true,
      httpStatus: res.status,
    });
  }
  if (res.status >= 400) {
    // 4xx generally won't succeed on retry (except 408/429).
    const retryable = res.status === 408 || res.status === 429;
    throw new ScrapeError(`http ${res.status}`, { retryable, httpStatus: res.status });
  }

  const html = typeof res.data === "string" ? res.data : String(res.data ?? "");
  const $ = cheerio.load(html);
  const title = ($("title").first().text() || "").trim().slice(0, 500);
  const description =
    ($('meta[name="description"]').attr("content") ||
      $('meta[property="og:description"]').attr("content") ||
      "").trim().slice(0, 1000);
  const text = $("body").text().replace(/\s+/g, " ").trim();
  const wordCount = text ? text.split(" ").length : 0;

  return {
    httpStatus: res.status,
    title,
    description,
    wordCount,
    textSample: text.slice(0, 500),
  };
}
