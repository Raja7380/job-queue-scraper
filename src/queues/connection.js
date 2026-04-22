import IORedis from "ioredis";
import { config } from "../config.js";

// BullMQ requires these options on the connection.
export const connection = new IORedis(config.redisUrl, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});
