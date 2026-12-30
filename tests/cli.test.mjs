import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { exampleRun, flipManifest } from "../apps/assay-site/engine/example.js";
import { signReport } from "../apps/assay-site/engine/crypto-report.js";

const corpus = JSON.parse(await readFile(new URL("../vectors/open-agentic-web.json", import.meta.url)));
const cli = fileURLToPath(new URL("../packages/cli/assay-check.mjs", import.meta.url));
function invoke(cwd, args, status) {
  const result = spawnSync(process.execPath, [cli, ...args, "--json"], { cwd, encoding: "utf8" });
  assert.equal(result.status, status, result.stdout + result.stderr);
  return JSON.parse(result.stdout);
}

test("CLI checks a local report, signer, missing terms, one-byte drift and failed evidence", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "assay-cli-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const write = (name, value) => writeFile(join(cwd, name), value);
  const run = await exampleRun(corpus);
  const report = await signReport({ ...run, approve: () => true });
  for (const [name, value] of Object.entries(run.files)) await write(name, value);
  await write("report", JSON.stringify(report));
  await write("pin", JSON.stringify(report.publicKey));
  const args = ["report", "--manifest", "manifest", "--network", "network", "--terms", "terms"];
  assert.equal(invoke(cwd, [...args, "--key", "pin"], 0).signer, "MATCH");
  assert.equal(invoke(cwd, args.slice(0, -2), 1).status, "UNCHECKED");
  const bytes = flipManifest(run.files).manifest;
  const original = Buffer.from(run.files.manifest);
  assert.equal(bytes.filter((b, i) => b !== original[i]).length, 1);
  await write("manifest", bytes);
  assert.equal(invoke(cwd, args, 1).status, "STALE");
  await write("manifest", original);
  const failed = await signReport({ ...await exampleRun(corpus, "changed"), approve: () => true });
  await write("report", JSON.stringify(failed));
  assert.equal(invoke(cwd, args, 1).verdict, "FAIL");
  assert.equal(invoke(cwd, [...args, "--key", "pin"], 1).signer, "MISMATCH");
  assert.equal(invoke(cwd, ["--replay", "report", "--key", "pin"], 1).ok, false);
});

test("CLI self-test is explicitly fictional and malformed invocations exit 1", () => {
  assert.equal(invoke(undefined, ["--self-test"], 0).mode, "fixture");
  assert.equal(invoke(undefined, ["--replay", "example"], 1).ok, false);
  assert.equal(invoke(undefined, [], 1).ok, false);
});
