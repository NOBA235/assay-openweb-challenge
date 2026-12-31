// One public café question, no fallback, no automatic publication.
// The signed output stays in an ignored directory for review.
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { root } from "./release.mjs";
import { buildFixtureLineage } from "../apps/assay-site/engine/mutator.js";
import { questions } from "../apps/assay-site/engine/comparison.js";
import { createLiveRunner, sealReplay, openReplay } from "../apps/assay-site/engine/model-runner.js";
import corpus from "../vectors/open-agentic-web.json" with { type: "json" };

const model = "ternary-bonsai-27b";
const [{ prompt }] = questions(buildFixtureLineage(corpus, { scenario: "baseline" }).nodes);
const endpoint = "https://api.otari.ai/api/v1/chat/completions";

export function reviewStep(step, key) {
  if (JSON.stringify(step).includes(key)) throw new Error("Sensitive data. Capture withheld.");
  if (step.reportedUsd > 0) throw new Error("Provider reported a charge of USD " + step.reportedUsd + ". Capture withheld.");
  if (step.estimatedUsd !== 0) throw new Error("Invalid zero-rate estimate. Capture withheld.");
  if (step.served !== model) {
    const id = /^[a-zA-Z0-9._:/-]{1,180}$/.test(step.served) ? step.served : "[unrecognized ID]";
    throw new Error("Served model differs: " + id + ". Reported USD: " +
      (step.reportedUsd ?? "unavailable") + ". Capture withheld.");
  }
}

async function capture() {
  if (!process.argv.includes("--confirm-single-sample")) {
    console.log({ model, endpoint, prompt, maxTokens: 256, maxUsd: 0 });
    return;
  }
  const key = parseEnv(readFileSync(join(root, ".env.local"), "utf8")).CONFORMANCE_OTARI_API_KEY;
  const runner = createLiveRunner({ model, key, region: "global", requireFreeOtari: true, maxCalls: 1,
    maxTokens: 256, maxUsd: 0, approve: item => item.endpoint === endpoint && item.prompt === prompt &&
      item.model === model && item.reserveUsd === 0 });
  try {
    const step = await runner.complete(prompt);
    reviewStep(step, key);
    const trace = await sealReplay([step], draft => draft.steps.length === 1 && draft.steps[0] === step);
    const check = await openReplay(trace, trace.publicKey);
    if (!check.available || check.count !== 1) throw new Error("Invalid capture.");
    const base = join(root, ".assay-build");
    mkdirSync(base, { recursive: true });
    const dir = mkdtempSync(join(base, "capture-"));
    for (const [name, data] of [["trace.json", trace], ["key.json", trace.publicKey]]) {
      writeFileSync(join(dir, name), JSON.stringify(data, null, 2) + "\n");
    }
    console.log("Signed single-model reply saved for review:", dir);
    console.log("Input tokens:", step.input, "Output tokens:", step.output);
  } finally { runner.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  capture().catch(error => {
    console.error(/otk_/i.test(error.message) ? "Sensitive error suppressed." : error.message);
    process.exitCode = 1;
  });
}
