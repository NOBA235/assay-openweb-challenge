import test from "node:test";
import assert from "node:assert/strict";
import { createLiveRunner, openReplay, sealReplay } from "../apps/assay-site/engine/model-runner.js";

// Exercise serialization in memory with a test double. No trace fixture is
// exported, installed as a replay, or accepted as evidence about a real site.
async function receipt(t) {
  t.mock.method(globalThis, "fetch", async () => Response.json({
    model: "unit-test", usage: { prompt_tokens: 2, completion_tokens: 2 },
    choices: [{ message: { content: "Synthetic unit test" } }],
  }));
  const runner = createLiveRunner({
    key: "sk-or-" + "test-only", provider: "openrouter", model: "openrouter/free", approve: () => true,
  });
  return runner.complete("Unit test");
}

test("an empty library makes no requests and supplies no placeholder steps", async t => {
  t.mock.method(globalThis, "fetch", assert.fail);
  assert.equal((await openReplay()).available, false);
  await assert.rejects(sealReplay([{ content: "fixture" }], () => true), /completed calls/);
});

test("the review covers the exact immutable trace with no credentials", async t => {
  const step = await receipt(t);
  await assert.rejects(sealReplay([step], draft => {
    assert.ok(Object.isFrozen(draft.steps[0]));
    assert.doesNotMatch(JSON.stringify(draft), /sk-or-/);
    return false;
  }), { name: "AbortError" });
  await assert.rejects(sealReplay([step, step], () => true));
  await assert.rejects(sealReplay([{ ...step }], () => true));
});

test("offline playback requires the pinned signer, checks every step and supports reset", async t => {
  const step = await receipt(t);
  const trace = await sealReplay([step], () => true);
  const pin = structuredClone(trace.publicKey);
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", assert.fail);
  const copy = structuredClone(trace);
  const player = await openReplay(copy, pin);
  copy.steps[0].content = "Edited";
  assert.deepEqual(player.next(), step);
  assert.equal(player.next(), null);
  player.reset();
  assert.deepEqual(player.next(), step);
  await assert.rejects(openReplay(copy, pin), /integrity/);
  await assert.rejects(openReplay(trace), /untrusted/);
  await assert.rejects(openReplay(trace, { ...pin, x: "wrong" }), /untrusted/);
});
