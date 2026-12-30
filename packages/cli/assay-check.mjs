#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFile } from "node:fs/promises";
import { verifyReport, signReport } from "../../apps/assay-site/engine/crypto-report.js";
import { openReplay } from "../../apps/assay-site/engine/model-runner.js";
import { exampleRun, flipManifest } from "../../apps/assay-site/engine/example.js";

const usage = `Usage:
  assay-check REPORT --manifest FILE --network FILE [--terms FILE] [--key PUBLIC_JWK] [--json]
  assay-check --replay TRACE --key PUBLIC_JWK [--json]
  assay-check --self-test [--json]

All inputs are local files. A report needs current bytes and a PASS verdict.
Without --key the report signer is unpinned. Replay always requires a separate key.`;
const jsonFile = async path => JSON.parse(await readFile(path, "utf8"));
const file = { type: "string" };
const flag = { type: "boolean" };

async function run() {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true, options: {
      manifest: file, network: file, terms: file, key: file, replay: file,
      "self-test": flag, json: flag, help: flag,
    },
  });
  if (options.help) return { ok: true, help: usage };
  const { manifest, network, terms, key, replay } = options;
  const selfTest = options["self-test"];
  if (selfTest || replay) {
    if (positionals.length || manifest || network || terms || (selfTest && (key || replay))) throw new Error(usage);
    if (selfTest) {
      const corpus = await jsonFile(new URL("../../vectors/open-agentic-web.json", import.meta.url));
      const example = await exampleRun(corpus);
      const report = await signReport({ ...example, approve: () => true });
      const initial = await verifyReport(report, { files: example.files, trustedKey: report.publicKey });
      const edited = await verifyReport(report, { files: flipManifest(example.files) });
      return {
        mode: "fixture", ok: initial.verdict === "PASS" && initial.signer === "MATCH" && edited.status === "STALE",
        baseline: initial.verdict, edited: edited.status,
      };
    }
    if (!key) throw new Error("Replay requires --key PUBLIC_JWK.");
    const player = await openReplay(await jsonFile(replay), await jsonFile(key));
    if (!player.available) throw new Error("Missing capture.");
    return { mode: "replay", ok: true, integrity: true, steps: player.count };
  }
  if (positionals.length !== 1 || !manifest || !network) throw new Error(usage);
  const files = { manifest: await readFile(manifest), network: await readFile(network) };
  if (terms) files.terms = await readFile(terms);
  const trustedKey = key ? await jsonFile(key) : undefined;
  const result = await verifyReport(await jsonFile(positionals[0]), { files, trustedKey });
  return { mode: "report", ok: result.verdict === "PASS" && (!key || result.signer === "MATCH"), ...result };
}

let result;
try {
  result = await run();
} catch (error) {
  result = { ok: false, error: error instanceof SyntaxError ? "Invalid JSON input." : error.message };
}
if (process.argv.includes("--json")) console.log(JSON.stringify(result));
else if (result.help) console.log(result.help);
else if (result.error) console.error(result.error);
else console.log(Object.entries(result).map(([name, value]) => name + "=" + value).join(" "));
process.exitCode = result.ok ? 0 : 1;
