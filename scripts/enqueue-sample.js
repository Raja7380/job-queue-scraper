import axios from "axios";

const API = process.env.API_URL || "http://localhost:3000";

const sampleUrls = [
  "https://example.com",
  "https://www.iana.org/",
  "https://httpbin.org/html",
  "https://httpbin.org/status/500", // will exhaust retries -> DLQ
  "https://httpbin.org/status/404", // non-retryable -> immediate fail
  "https://httpbin.org/delay/1",
];

async function main() {
  const res = await axios.post(`${API}/batches`, {
    name: "sample-batch",
    urls: sampleUrls,
  });
  console.log("enqueued:", res.data);
  console.log(`poll: curl ${API}/batches/${res.data.batchId}`);
  console.log(`UI:   ${API}/admin/queues`);
}

main().catch((err) => {
  console.error("failed:", err.response?.data ?? err.message);
  process.exit(1);
});
