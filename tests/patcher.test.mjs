import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseHocon } from "../apps/assay-site/runtime/hocon.js";
import { suggestClosedPeers, suggestInstructions } from "../apps/assay-site/engine/patcher.js";

async function apply(file, source, diff) {
  const cwd = await mkdtemp(join(tmpdir(), "assay-patch-"));
  try {
    await writeFile(join(cwd, file), source);
    // Test the patch bytes independently of the user's Windows checkout policy.
    execFileSync("git", ["-c", "core.autocrlf=false", "apply", "-"], { cwd, input: diff });
    return await readFile(join(cwd, file), "utf8");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

const file = "assay.hocon";
const source = await readFile(new URL("../apps/assay-site/assay.hocon", import.meta.url), "utf8");
const args = { file, source, agent: "judge_auditor", result: { family: "grounding", verdict: "FAIL" } };

test("git applies the HOCON diff to one specialist without rewriting the network", async () => {
  const { diff } = suggestInstructions(args);
  assert.equal(diff.split("\n").filter(l => l.startsWith("+") && !l.startsWith("+++")).length, 1);
  const after = await apply(file, source, diff);
  const expected = parseHocon(source);
  const changed = parseHocon(after);
  const judge = changed.tools.find(t => t.name === args.agent);
  assert.match(judge.instructions, /Use only facts/);
  expected.tools.find(t => t.name === args.agent).instructions = judge.instructions;
  assert.deepEqual(changed, expected);
  assert.equal(suggestInstructions({ ...args, source: after }), null);
});

test("manifest patch preserves CRLF, unrelated modes and missing final newline", async () => {
  const original = JSON.stringify({
    deployment: { mode: "open" }, allowed_peers: [], peer_policy: { mode: "open" },
  }, null, 2).replaceAll("\n", "\r\n");
  const finding = { verdict: "FAIL", findings: ["peer-limit"] };
  const { diff } = suggestClosedPeers(original, finding);
  const after = await apply("agent-manifest.json", original, diff);
  assert.equal(after, original.replace(/"open"(?=[^"]*$)/, '"closed"'));
  assert.equal(suggestClosedPeers(after, finding), null);
  assert.equal(suggestClosedPeers(original.replace("[]", '["https://example.org"]'), finding), null);
});

test("no edit for inconclusive evidence, unsafe names or ambiguous targets", () => {
  assert.equal(suggestInstructions({ ...args, result: { verdict: "UNKNOWN" } }), null);
  assert.throws(() => suggestInstructions({ ...args, file: "../other.hocon" }), /file name/);
  assert.throws(() => suggestInstructions({ ...args, agent: "missing" }), /unique/);
});
