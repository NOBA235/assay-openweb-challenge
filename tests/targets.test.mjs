import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fetchTarget, loadTarget } from "../apps/assay-site/engine/target-loader.js";
import { compileInvariants, validateTerms } from "../apps/assay-site/engine/invariants.js";
import { registerActions } from "../apps/assay-site/site-actions.js";

const read = path => readFile(new URL("../" + path, import.meta.url));
const site = "apps/assay-site/";
const files = {
  manifest: await read(site + "agent-manifest.json"),
  network: await read(site + "assay.network.json"),
  terms: await read(site + "agent-terms.json"),
};
const origin = "https://publisher.example/";
const url = origin + "agent-manifest.json";

test("uploads and pasted text keep exact bytes, including CRLF and UTF-8 BOM", async () => {
  const manifest = new Blob(["\uFEFF", files.manifest, "\r\n"]);
  const target = await loadTarget({ manifest, network: files.network.toString() });
  assert.equal(target.hashes.manifest, createHash("sha256").update(new Uint8Array(await manifest.arrayBuffer())).digest("hex"));
  assert.notEqual(target.hashes.manifest, (await loadTarget(files)).hashes.manifest);
  assert.equal(target.hashes.terms, null);
  assert.throws(() => { target.network.tools[0].name = "different"; });
});

test("rejects malformed input, ambiguous networks and mismatched front agents", async () => {
  const entry = JSON.parse(files.manifest).networks[0];
  const manifest = JSON.stringify({ networks: [entry, { ...entry, name: "other" }] });
  await assert.rejects(loadTarget({ ...files, manifest }), /exactly one/);
  assert.equal((await loadTarget({ ...files, manifest, name: "assay" })).name, "assay");
  for (const network of ["{", "null", "[]", "{}", new Uint8Array([255]), "x".repeat(2097153)]) {
    await assert.rejects(loadTarget({ ...files, network }));
  }
});

test("approval covers each URL separately, with no cookies or redirects", async () => {
  const approved = [];
  const calls = [];
  const target = await fetchTarget(url, {
    includeTerms: true,
    approve: value => { approved.push(value); return true; },
    fetchImpl: async (value, options) => {
      calls.push(value);
      assert.deepEqual(approved, calls);
      assert.equal(options.credentials, "omit");
      assert.equal(options.redirect, "error");
      assert.equal(options.referrerPolicy, "no-referrer");
      assert.equal(options.headers, undefined);
      return new Response(Object.values(files)[calls.length - 1]);
    },
  });
  assert.deepEqual(calls, [url, origin + "assay.network.json", origin + "agent-terms.json"]);
  assert.deepEqual(target.hashes, (await loadTarget(files)).hashes);
});

test("declines and unsafe routes stop before the next request", async () => {
  await assert.rejects(fetchTarget(url, { fetchImpl: assert.fail }), { name: "AbortError" });
  for (const invalid of ["http://publisher.example/", "https://me@publisher.example/", url + "?query=1"]) {
    await assert.rejects(fetchTarget(invalid, { approve: () => true, fetchImpl: assert.fail }), /HTTPS/);
  }
  for (const crossOrigin of [true, false]) {
    const manifest = JSON.parse(files.manifest);
    if (crossOrigin) manifest.networks[0].hocon = "https://other.example/site.json";
    let calls = 0;
    await assert.rejects(fetchTarget(url, {
      approve: value => value === url,
      fetchImpl: async () => { calls++; return Response.json(manifest); },
    }), crossOrigin ? /same-origin/ : /declined/);
    assert.equal(calls, 1);
  }
});

test("a failed or oversize transfer never becomes a partial snapshot", async () => {
  for (const response of [new Response(null, { status: 404 }), new Response(new Uint8Array(2097153))]) {
    await assert.rejects(fetchTarget(url, { approve: () => true, fetchImpl: async () => response }), /unavailable|2 MiB/);
  }
});

test("the official Little Oven Pizza network exposes five tools and two peer origins", async () => {
  const base = "vendor/agentic-web-ref/examples/marrow_point_pizza_agentified/";
  const target = await loadTarget({
    manifest: await read(base + "agent-manifest.json"),
    network: await read(base + "little_oven_pizza.network.json"),
  });
  const rules = compileInvariants(target);
  assert.equal(target.front, "little_oven_assistant");
  const tools = rules.find(r => r.kind === "tools").names;
  assert.equal(tools.filter(n => n.startsWith("website_")).length, 5);
  assert.ok(tools.includes("website_place_demo_order"));
  assert.deepEqual(rules.find(r => r.kind === "peers").allowed, ["http://127.0.0.1:8080", "http://localhost:8081"]);
  assert.equal(rules.find(r => r.name === "place_demo_order").effect, "unknown");
  assert.equal(rules.find(r => r.kind === "sly_data").toDownstream, false);
  assert.ok(!rules.some(r => r.kind === "publisher"));
});

test("action effects, explicit constraints and private context directions stay distinct", async () => {
  const target = structuredClone(await loadTarget(files));
  target.manifest.actions.effects = { irreversible: ["export_plan"] };
  target.network.metadata.not_supported = ["publish"];
  target.network.tools[0].allow = {
    sly_data: true, to_downstream: { sly_data: ["name"] },
    from_downstream: { sly_data: { booking: "id" } }, to_upstream: { sly_data: false },
  };
  const catalog = [];
  registerActions({ register: entry => catalog.push(entry) });
  const rules = compileInvariants(target, { catalog });
  assert.equal(rules.find(r => r.name === "export_plan").effect, "irreversible");
  assert.equal(rules.find(r => r.kind === "not_supported").name, "publish");
  const rule = rules.find(r => r.kind === "sly_data");
  assert.deepEqual(rule.toDownstream, ["name"]);
  assert.deepEqual(rule.fromDownstream, { booking: "id" });
  assert.equal(rule.toUpstream, false);
  target.manifest.actions.effects.read = ["export_plan"];
  assert.throws(() => compileInvariants(target), /Conflicting/);
});

test("publisher schema and validator agree on the terms shipped with Assay", async () => {
  const terms = JSON.parse(files.terms);
  const schema = JSON.parse(await read("packages/spec/agent-terms.schema.json"));
  assert.deepEqual(Object.keys(schema.properties).sort(), Object.keys(validateTerms(terms)).sort());
  assert.equal(schema.additionalProperties, false);
  for (const invalid of [{ publisher: " " }, { max_peer_hops: -1 }, { require_attribution: 1 }, { other: true }]) {
    assert.throws(() => validateTerms({ ...terms, ...invalid }));
  }
});
