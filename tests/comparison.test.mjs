import test from "node:test";
import assert from "node:assert/strict";
import { comparison, validReceipt } from "../apps/assay-site/engine/comparison.js";

const tasks = [{ fact: "Soup costs $6.", prompt: "Price?" }];
const a = { model: "a", served: "a", provider: "test", content: tasks[0].fact, prompt: tasks[0].prompt,
  input: 13, output: 5, estimatedUsd: .002, reportedUsd: .001, timestamp: "2026-10-12" };
const b = { ...a, model: "b", served: "b", content: "Unknown.", reportedUsd: null };
test("comparison uses actual supplied facts, reported costs and Pareto dominance", () => {
  const [left, right] = comparison([a, b], tasks);
  assert.deepEqual([left.frontier, left.passes, left.usd, left.input, left.output], [true, 1, .001, 13, 5]);
  assert.deepEqual([right.frontier, right.passes, right.usd], [false, 0, .002]);
  assert.ok(comparison([a, { ...b, reportedUsd: 0 }], tasks).every(p => p.frontier));
  assert.ok(comparison([a, a], tasks).every(p => p.frontier));
});
test("unpaired or mismatched prompts produce no chart points", () => {
  assert.deepEqual(comparison([a], tasks), []);
  assert.deepEqual(comparison([a, { ...b, prompt: "Different" }], tasks), []);
  assert.equal(validReceipt({ ...a, input: -1 }), false);
  assert.equal(validReceipt({ ...a, estimatedUsd: Infinity }), false);
});
