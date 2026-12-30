import test from "node:test";
import assert from "node:assert/strict";
import { createLiveRunner, compareModels } from "../apps/assay-site/engine/model-runner.js";

// No transport in this suite can reach a provider.
const settings = { rates: { input: 2, output: 4 }, maxUsd: 0.1, maxTokens: 64, approve: () => true };
const example = prefix => prefix + "unit" + "-test-only";
const defaults = { ...settings, key: example("otk_") };
function reply(content = "Example response", usage = { prompt_tokens: 10, completion_tokens: 5 }) {
  return Response.json({ choices: [{ message: { content } }], model: "example", usage });
}

for (const [provider, prefix, base] of [
  ["otari", "otk_", "https://api.otari.ai/api/v1"],
  ["otari", "otk_v1_eu_", "https://eu.api.otari.ai/api/v1"],
  ["openrouter", "sk-or-", "https://openrouter.ai/api/v1"],
  ["openai", "sk-proj-", "https://api.openai.com/v1"],
  ["gemini", "AQ.", "https://generativelanguage.googleapis.com/v1beta/openai"],
  ["anthropic", "sk-ant-", "https://api.anthropic.com/v1"],
]) {
  test(provider + " uses only " + base, async t => {
    const key = example(prefix);
    const calls = t.mock.method(globalThis, "fetch", async () => reply());
    let review;
    const runner = createLiveRunner({
      ...settings, provider, key, endpoint: "https://other.example", approve: item => { review = item; return true; },
    });
    const receipt = await runner.complete("What is available?");
    assert.equal(calls.mock.callCount(), 1);
    const [url, options] = calls.mock.calls[0].arguments;
    assert.equal(url, base + "/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer " + key);
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.referrerPolicy, "no-referrer");
    if (provider === "anthropic") assert.equal(options.headers["anthropic-dangerous-direct-browser-access"], "true");
    assert.equal(JSON.parse(options.body).max_tokens, 64);
    assert.ok(!JSON.stringify([runner, review, receipt, options.body, url]).includes(key));
    assert.deepEqual([receipt.input, receipt.output], [10, 5]);
  });
}

test("invalid regions, providers, keys, prices and limits fail closed", t => {
  const calls = t.mock.method(globalThis, "fetch", assert.fail);
  for (const config of [
    { region: "eu" }, { key: example("otk_v1_eu_"), region: "global" },
    { key: example("sk-or-") }, { key: "demo" }, { key: "otk_bad\nvalue" },
    { provider: "constructor" }, { provider: "https://other.example" }, { maxCalls: 25 },
    { rates: null }, { maxUsd: NaN }, { maxTokens: 0 }, { model: "mock-1" },
  ]) assert.throws(() => createLiveRunner({ ...defaults, ...config }));
  assert.equal(calls.mock.callCount(), 0);
});

test("approval is per call and sensitive prompts never reach the transport", async t => {
  const calls = t.mock.method(globalThis, "fetch", assert.fail);
  for (const approve of [undefined, () => false, () => "yes"]) {
    const runner = createLiveRunner({ ...defaults, approve });
    await assert.rejects(runner.complete("Review"), { name: "AbortError" });
    assert.equal(runner.meter().calls, 0);
  }
  const runner = createLiveRunner(defaults);
  await assert.rejects(runner.complete("My key is " + defaults.key), /Unsafe/);
  await assert.rejects(runner.complete(example("sk-or-")), /Unsafe/);
  runner.close();
  await assert.rejects(runner.complete("Review"), /closed/);
  assert.equal(calls.mock.callCount(), 0);
});

test("preflight spend checks, exact token totals and caller-supplied INR conversion", async t => {
  const calls = t.mock.method(globalThis, "fetch", async () => reply());
  await assert.rejects(createLiveRunner({ ...defaults, maxUsd: 0.00001 }).complete("Hello"), /cap/);
  assert.equal(calls.mock.callCount(), 0);
  const runner = createLiveRunner({ ...defaults, inrPerUsd: 80, maxCalls: 1 });
  await runner.complete("Hello");
  assert.equal(runner.meter().usd, 0.00004);
  assert.equal(runner.meter().inr, 0.00004 * 80);
  await assert.rejects(runner.complete("Again"), /limit/);
  assert.equal(calls.mock.callCount(), 1);
});

test("a pending approval prevents concurrent reservations", async t => {
  const calls = t.mock.method(globalThis, "fetch", async () => reply());
  const { promise, resolve } = Promise.withResolvers();
  const runner = createLiveRunner({ ...defaults, approve: () => promise });
  const pending = runner.complete("First");
  await assert.rejects(runner.complete("Second"), /busy/);
  resolve(true);
  await pending;
  assert.equal(calls.mock.callCount(), 1);
});

test("free routing still enforces 24 calls and never guesses missing usage", async t => {
  const calls = t.mock.method(globalThis, "fetch", async () => reply());
  const runner = createLiveRunner({ provider: "openrouter", key: example("sk-or-"), model: "openrouter/free", approve: () => true });
  for (let i = 0; i < 24; i++) await runner.complete("Menu");
  assert.equal(runner.meter().usd, 0);
  await assert.rejects(runner.complete("One more"), /limit/);
  assert.equal(calls.mock.callCount(), 24);
});

test("failures are redacted, consume reservations and never trigger fallback", async t => {
  const responses = [
    () => { throw new Error(defaults.key); },
    () => new Response(defaults.key, { status: 421 }),
    () => reply(defaults.key), () => reply("Hello", {}),
  ];
  const calls = t.mock.method(globalThis, "fetch", async () => responses.shift()());
  const runner = createLiveRunner(defaults);
  for (let i = 1; i <= 4; i++) {
    const before = runner.meter().usd;
    await assert.rejects(runner.complete("Menu"), error => !error.message.includes(defaults.key));
    assert.ok(runner.meter().usd > before);
    assert.equal(calls.mock.callCount(), i);
  }
});

test("an unexpectedly high provider cost prevents further requests", async t => {
  t.mock.method(globalThis, "fetch", async () => reply("Answer", { prompt_tokens: 1, completion_tokens: 1, cost: 0.12 }));
  const runner = createLiveRunner(defaults);
  const receipt = await runner.complete("Hello");
  assert.equal(receipt.reportedUsd, 0.12);
  assert.equal(runner.meter().usd, 0.12);
  await assert.rejects(runner.complete("Again"), /closed/);
});

test("comparison uses identical ordered prompts and separate budgets", async t => {
  const calls = t.mock.method(globalThis, "fetch", async () => reply());
  const left = createLiveRunner(defaults);
  const right = createLiveRunner({ ...defaults, model: "second" });
  const rows = await compareModels(left, right, ["Hours?", "Menu?"]);
  assert.deepEqual(rows.map(r => [r.first.prompt, r.second.prompt]), [["Hours?", "Hours?"], ["Menu?", "Menu?"]]);
  assert.equal(calls.mock.callCount(), 4);
  assert.equal(left.meter().calls, 2);
  assert.equal(right.meter().calls, 2);
});
