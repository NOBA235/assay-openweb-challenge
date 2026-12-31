import test from "node:test";
import assert from "node:assert/strict";
import { zeroPrice } from "../apps/assay-site/engine/otari-pricing.js";
import { createLiveRunner } from "../apps/assay-site/engine/model-runner.js";
import { reviewStep } from "../scripts/capture-free-otari.mjs";

const flat = {
  input_price_per_million: 0, output_price_per_million: "0.000", pricing_tiers: [],
  unit: "token", rates: { text: { input: { price: 0, unit: "token" }, output: { price: 0 } } },
};

test("single-response review distinguishes provider charges, changed routes and sensitive data", () => {
  const sample = { served: "ternary-bonsai-27b", estimatedUsd: 0, reportedUsd: null };
  const key = "unit-only-credential";
  assert.doesNotThrow(() => reviewStep(sample, key));
  assert.throws(() => reviewStep({ ...sample, reportedUsd: 0.001 }, key), /charge of USD 0.001/);
  assert.throws(() => reviewStep({ ...sample, served: "other" }, key), /Served model differs: other/);
  assert.throws(() => reviewStep({ ...sample, served: key }, key), { message: "Sensitive data. Capture withheld." });
});

test("real conformance requires explicit zero input, output and auxiliary rates", () => {
  assert.equal(zeroPrice({ pricing: flat }), true);
  for (const pricing of [undefined, {}, { prompt: 0, completion: 0 }, { ...flat, request: 1 },
    { ...flat, pricing_tiers: [{}] }, { ...flat, unit: "image" }, { ...flat, input_price_per_million: 0.09 },
    { ...flat, rates: { text: { input: { price: 0 }, output: { price: 0.28 } } } }]) {
    assert.equal(zeroPrice({ pricing }), false);
  }
});

test("free-only requests recheck the exact model and stop before any nonzero-rate inference", async t => {
  let pricing = flat;
  const calls = t.mock.method(globalThis, "fetch", async url => url.endsWith("/models") ?
    Response.json({ data: [{ id: "test-chat", type: "chat", pricing }] }) :
    Response.json({ model: "test-chat", choices: [{ message: { content: "test" } }],
      usage: { prompt_tokens: 2, completion_tokens: 1 } }));
  const runner = createLiveRunner({ key: "otk_" + "unit-test", model: "test-chat", requireFreeOtari: true, approve: () => true });
  await runner.complete("hours");
  pricing = { ...flat, output_price_per_million: 0.28 };
  await assert.rejects(runner.complete("menu"), /zero-rate/);
  assert.equal(runner.meter().calls, 1);
  assert.deepEqual(calls.mock.calls.map(c => c.arguments[0]), ["models", "chat/completions", "models"]
    .map(path => "https://api.otari.ai/api/v1/" + path));
});
