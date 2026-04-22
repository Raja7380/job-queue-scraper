import { Queue, QueueEvents } from "bullmq";
import { connection } from "./connection.js";

export const QUEUE_NAMES = {
  scrape: "scrape",
  enrich: "enrich",
  deadLetter: "dead-letter",
};

// Shared default options: exponential backoff + keep history bounded.
const defaultJobOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000 },
  removeOnComplete: { age: 3600, count: 1000 },
  removeOnFail: { age: 24 * 3600, count: 5000 },
};

export const scrapeQueue = new Queue(QUEUE_NAMES.scrape, {
  connection,
  defaultJobOptions,
});

export const enrichQueue = new Queue(QUEUE_NAMES.enrich, {
  connection,
  defaultJobOptions,
});

// Dead-letter queue: jobs that exhausted retries get copied here for inspection.
// We never process this queue automatically - it exists so you can query it.
export const deadLetterQueue = new Queue(QUEUE_NAMES.deadLetter, {
  connection,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: false,
    removeOnFail: false,
  },
});

export const scrapeQueueEvents = new QueueEvents(QUEUE_NAMES.scrape, { connection });
export const enrichQueueEvents = new QueueEvents(QUEUE_NAMES.enrich, { connection });

export async function closeAll() {
  await Promise.all([
    scrapeQueue.close(),
    enrichQueue.close(),
    deadLetterQueue.close(),
    scrapeQueueEvents.close(),
    enrichQueueEvents.close(),
  ]);
}
