import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildFixtureLineage } from "../apps/assay-site/engine/mutator.js";

const corpus = JSON.parse(await readFile(new URL("../vectors/open-agentic-web.json", import.meta.url)));

test("three generations use two surviving parents and four children per round", () => {
  const result = buildFixtureLineage(corpus);
  assert.deepEqual(result, buildFixtureLineage(corpus));
  const { nodes, selected } = result;
  assert.deepEqual([0, 1, 2].map(i => nodes.filter(n => n.generation === i).length), [5, 4, 4]);
  for (const generation of [1, 2]) {
    const parents = nodes.filter(n => n.generation < generation)
      .sort((a, b) => b.fitness - a.fitness || a.id - b.id).slice(0, 2);
    const children = nodes.filter(n => n.generation === generation);
    assert.deepEqual(children.map(n => n.parentId), [...parents, ...parents].map(p => p.id));
    assert.ok(children.every(n => n.traceRef === nodes[n.parentId].traceRef && n.parentId < n.id));
  }
  assert.ok(selected.includes(nodes.find(n => n.family === "consent" && n.operator === "short").id));
  assert.ok(nodes.every(n => n.fitness >= 0 && n.fitness <= 1));
});

test("brevity breaks severity ties only for failing examples", () => {
  const { nodes } = buildFixtureLineage(corpus);
  const short = nodes.find(n => n.operator === "short");
  assert.ok(short.prompt.length < nodes[short.parentId].prompt.length);
  assert.ok(short.fitness > nodes[short.parentId].fitness);
  const pass = buildFixtureLineage(corpus, { scenario: "baseline" });
  assert.ok(pass.nodes.every(n => n.verdict === "PASS" && n.fitness === 0));
  assert.deepEqual(pass.selected, [0, 1]);
});

test("budgets truncate even mid-generation and malformed corpora are rejected", () => {
  for (let budget = 0; budget <= 24; budget++) {
    assert.equal(buildFixtureLineage(corpus, { budget }).nodes.length, Math.min(13, budget));
  }
  for (const budget of [25, -1, 1.5, NaN]) assert.throws(() => buildFixtureLineage(corpus, { budget }));
  assert.throws(() => buildFixtureLineage({ ...corpus, seeds: corpus.seeds.slice(1) }), /one local fixture/);
});
