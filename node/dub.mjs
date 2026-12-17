// Dub one video with the MediaStrata REST API. Node 18+, no dependencies.
//
//   export MEDIASTRATA_KEY="msk_..."
//   node dub.mjs interview.mp4 es,fr 754.2
//
// The third argument is the video's length in seconds, used for the estimate (the order is charged for the length
// the server measures). Files up to 64 MiB go in one request; larger ones need the resumable upload
// (POST /uploads/resumable), see https://mediastrata.pro/docs/api.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { createInterface } from "node:readline/promises";

const API = process.env.MEDIASTRATA_API ?? "https://mediastrata.pro/api/v1";
const KEY = process.env.MEDIASTRATA_KEY;
if (!KEY) throw new Error("export MEDIASTRATA_KEY first (an API key from your account page)");
const [file, langsArg, secondsArg] = process.argv.slice(2);
if (!file || !langsArg || !secondsArg) throw new Error("usage: node dub.mjs <video file> <languages, e.g. es,fr> <length in seconds>");
const languages = langsArg.split(",");
const seconds = Number(secondsArg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, path, body, headers = {}) {
  const init = { method, headers: { Authorization: `Bearer ${KEY}`, ...headers } };
  if (body instanceof Uint8Array) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers["Content-Type"] = "application/json";
  }
  const res = await fetch(API + path, init);
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

// 1. What the order would use and cost now.
const q = new URLSearchParams({ seconds: String(seconds), languages: languages.join(",") });
console.log((await api("GET", `/orders/estimate?${q}`)).estimate);
const rl = createInterface({ input: process.stdin, output: process.stdout });
const ok = await rl.question("Place this order? It spends trial minutes, plan minutes or money. [y/N] ");
rl.close();
if (ok.trim() !== "y") {
  console.log("Nothing ordered.");
  process.exit(0);
}

// 2. Upload the file as raw bytes; the name goes URL-encoded in X-File-Name.
const name = basename(file);
const upload = await api("POST", "/uploads", new Uint8Array(await readFile(file)), {
  "Content-Type": "application/octet-stream",
  "X-File-Name": encodeURIComponent(name),
});
console.log("upload", upload.id);

// 3. Order the dub. orderKey makes a retry of this call return the same order instead of a second one.
let order = (
  await api("POST", "/orders", {
    targetLanguages: languages,
    orderKey: `example-${upload.id}`,
    videos: [{ key: "file1", title: name, estimatedSeconds: seconds, uploadId: upload.id }],
  })
).orders[0];
const videoId = order.videoId;
console.log("order", order.id, "video", videoId);

// 4. Wait for the file check and the payment: the order gets a jobId, or stops with a reason.
while (order.stage !== "started") {
  if (["rejected", "stopped", "paid"].includes(order.stage)) {
    throw new Error(`The order needs you (${order.stage}: ${order.reason ?? JSON.stringify(order.check)}); open the video's page on mediastrata.pro.`);
  }
  await sleep(10_000);
  order = await api("GET", `/orders/${order.id}`);
  console.log("order stage:", order.stage);
}
const jobId = order.jobId;

// 5. Follow the dub until the job is complete.
for (;;) {
  const job = await api("GET", `/videos/${videoId}/jobs/${jobId}`);
  console.log("job:", job.status, "/", job.phase);
  if (job.completion != null) break;
  if (job.status === "awaiting_transcript_review" || job.status === "awaiting_casting") {
    console.log("The job waits for your approval (an opt-in setting): approve it on mediastrata.pro or via the API.");
  }
  await sleep(30_000);
}

// 6. Download every delivered file: dubbed video, audio and subtitles per language.
const outcomes = await api("GET", `/videos/${videoId}/jobs/${jobId}/outcomes`);
for (const l of outcomes.languages) console.log(l.language, l.status, l.notes ?? "");
await mkdir("downloads", { recursive: true });
for (const out of outcomes.outputs) {
  const link = await api("GET", `/videos/${videoId}/jobs/${jobId}/media/${out.outputId}/link`);
  const res = await fetch(link.url);
  if (!res.ok) throw new Error(`download ${out.outputId}: ${res.status}`);
  const target = join("downloads", `${out.language}-${out.kind}-${out.outputId}`);
  await writeFile(target, new Uint8Array(await res.arrayBuffer()));
  console.log("saved", target);
}
