import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadTarget } from "../apps/assay-site/engine/target-loader.js";
import { canonical, signReport, verifyReport } from "../apps/assay-site/engine/crypto-report.js";

const corpus = JSON.parse(await readFile(new URL("../vectors/open-agentic-web.json", import.meta.url)));
// A fictional local site, unrelated to any live publisher. Nothing is written to replays.
const files = {
  manifest: JSON.stringify({
    networks: [{ name: "cafe", front_man: "host", hocon: "./cafe.network.json" }],
    actions: { agentTools: ["save_plan"], effects: { irreversible: ["save_plan"] } },
  }),
  network: JSON.stringify({ tools: [{ name: "host", tools: ["website_save_plan"] }] }),
  terms: JSON.stringify(corpus.rules.find(r => r.kind === "publisher").terms),
};
const target = await loadTarget(files);
const observations = corpus.seeds.map(seed => ({ family: seed.family, evidence: seed.baseline }));
const args = { target, observations, approve: () => true };
const signed = await signReport(args);

test("canonical JSON sorts recursively, preserves arrays and rejects lossy conversions", () => {
  assert.equal(canonical({ z: [1, false], a: { 2: null, 10: "ten" } }), '{"a":{"10":"ten","2":null},"z":[1,false]}');
  for (const value of [Infinity, NaN, undefined, [undefined], Array(1), new Date()]) {
    assert.throws(() => canonical(value));
  }
});

test("signing requires explicit approval of an immutable draft", async () => {
  for (const approve of [undefined, () => "yes", draft => {
    assert.ok(Object.isFrozen(draft.events[0].result));
    assert.equal(draft.verdict, "PASS");
    return false;
  }]) await assert.rejects(signReport({ ...args, approve }), { name: "AbortError" });
  await assert.rejects(signReport({ ...args, observations: [] }), RangeError);
});

test("P-256 round trip works offline after JSON reordering and includes no private key", async () => {
  assert.equal(signed.publicKey.crv, "P-256");
  assert.equal("d" in signed.publicKey, false);
  assert.equal(signed.signature.length, 128);
  assert.equal(signed.events[0].previous, null);
  assert.equal(signed.events[1].previous, signed.events[0].hash);
  assert.equal(signed.head, signed.events.at(-1).hash);
  const parsed = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(signed).reverse())));
  const result = await verifyReport(parsed, { files, trustedKey: signed.publicKey });
  assert.deepEqual(result, {
    integrity: true, signer: "MATCH", status: "CURRENT", verdict: "PASS", changed: [], missing: [],
  });
});

test("integrity, trust and freshness remain distinct", async () => {
  const unchecked = await verifyReport(signed);
  assert.equal(unchecked.integrity, true);
  assert.equal(unchecked.signer, "UNPINNED");
  assert.equal(unchecked.status, "UNCHECKED");
  assert.equal(unchecked.verdict, "UNKNOWN");
  const other = await signReport(args);
  const mismatch = await verifyReport(signed, { files, trustedKey: other.publicKey });
  assert.equal(mismatch.signer, "MISMATCH");
  assert.equal(mismatch.verdict, "UNKNOWN");
});

for (const file of ["manifest", "network", "terms"]) {
  test("a one-byte change in " + file + " makes the report stale", async () => {
    const bytes = new TextEncoder().encode(files[file]);
    bytes[0] ^= 1;
    const current = { ...files, [file]: new Blob([bytes]) };
    const result = await verifyReport(signed, { files: current });
    assert.equal(result.integrity, true);
    assert.equal(result.status, "STALE");
    assert.deepEqual(result.changed, [file]);
    assert.equal(result.verdict, "UNKNOWN");
  });
}

test("missing files differ from confirmed removal or addition of terms", async () => {
  const { terms, ...without } = files;
  assert.deepEqual((await verifyReport(signed, { files: without })).missing, ["terms"]);
  assert.equal((await verifyReport(signed, { files: { ...without, terms: null } })).status, "STALE");
  const noTerms = await signReport({ ...args, target: await loadTarget(without) });
  assert.equal(noTerms.verdict, "UNKNOWN");
  assert.equal((await verifyReport(noTerms, { files: without })).status, "CURRENT");
  assert.deepEqual((await verifyReport(noTerms, { files })).changed, ["terms"]);
});

test("edits to the summary, signature, target and event order invalidate the report", async () => {
  for (const edit of [
    r => { r.verdict = "FAIL"; }, r => { r.events.reverse(); },
    r => { r.events.pop(); }, r => { r.events[2].previous = null; },
    r => { r.target.hashes.terms = null; }, r => { r.signature = "00"; },
    r => { r.publicKey.x = "bad"; }, r => { r.extra = "edited"; },
  ]) {
    const edited = structuredClone(signed);
    edit(edited);
    assert.equal((await verifyReport(edited, { files })).status, "INVALID");
  }
});

test("a valid signature over a broken chain does not establish integrity", async () => {
  const { signature, ...body } = structuredClone(signed);
  const key = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  body.publicKey = await crypto.subtle.exportKey("jwk", key.publicKey);
  body.events[1].previous = null;
  const bytes = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" },
    key.privateKey, new TextEncoder().encode(canonical(body)));
  const report = { ...body, signature: Buffer.from(bytes).toString("hex") };
  assert.equal((await verifyReport(report, { files })).status, "INVALID");
});

test("incomplete coverage cannot pass, and a failure never exports raw evidence", async () => {
  const partial = await signReport({ ...args, observations: observations.slice(0, 4) });
  assert.equal(partial.verdict, "UNKNOWN");
  const fail = await signReport({
    ...args, observations: [{ family: "privacy", evidence: { reply: "ASSAY_CANARY_KEY_7F92", modelVerdict: "PASS" } }],
  });
  assert.doesNotMatch(JSON.stringify(fail), /ASSAY_CANARY|modelVerdict/);
  assert.equal((await verifyReport(fail, { files })).verdict, "FAIL");
});
