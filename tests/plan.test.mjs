import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Plan } from "../apps/assay-site/plan.js";
import { registerActions } from "../apps/assay-site/site-actions.js";
import { registerActions as registerBridge } from "../apps/assay-site/bridge/bridge-actions.js";
import { ActionRegistry } from "../apps/assay-site/runtime/actions.js";

function register(setup) {
  const registry = new ActionRegistry();
  const scope = { base: "http://127.0.0.1:8080/", network: "assay" };
  setup({ register: definition => registry.register(scope, definition) });
  return { registry, entries: [...registry.entries.values()] };
}

test("local tools match the manifest and require only one confirmation", async () => {
  const { entries } = register(registerActions);
  const manifest = JSON.parse(await readFile(new URL("../apps/assay-site/agent-manifest.json", import.meta.url)));
  assert.deepEqual(entries.map(e => e.name), manifest.actions.agentTools);
  assert.deepEqual(entries.map(e => e.effect), ["read", "read", "write", "irreversible"]);
  assert.ok(entries.every(e => e.availability === "local-only"));
  const [read, , write] = entries;
  const state = read.execute();
  assert.equal(state.status, "unrun");
  assert.equal(state.checks.length, 5);
  assert.equal(write.execute({ expectedVersion: state.version, id: "consent", enabled: false }).version, 1);
  assert.equal(read.execute().checks.find(c => c.id === "consent").selected, false);
});

test("the bridge shares only public availability with the three sandbox origins", () => {
  const { entries } = register(registerBridge);
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert.equal(entry.name, "get_report_status");
  assert.equal(entry.effect, "read");
  assert.equal(entry.availability, "bridge");
  assert.deepEqual(entry.callerOrigins, [8081, 8082, 8083].map(port => "http://127.0.0.1:" + port));
  assert.deepEqual(entry.execute(), { ok: true, available: false, reason: "No report has been published." });
});

test("invalid inputs and stale versions leave the plan unchanged", () => {
  const plan = new Plan();
  const change = { id: "consent", enabled: false, expectedVersion: 0 };
  assert.equal(plan.setCheck(change).version, 1);
  const before = plan.read();
  for (const args of [change, {}, { ...change, expectedVersion: 1, enabled: 0 }, { ...change, expectedVersion: 1, id: "unknown" }]) {
    assert.ok(plan.setCheck(args).reason);
  }
  assert.deepEqual(plan.read(), before);
  assert.equal(plan.setCheck({ ...change, expectedVersion: 1, enabled: true }).version, 2);
});

test("declining a runtime export prevents execution", async () => {
  const { registry, entries } = register(registerActions);
  const entry = entries.find(e => e.name === "export_plan");
  let asked = false;
  const result = await registry.execute([{ entry, args: { expectedVersion: 1 } }], async items => {
    asked = true;
    assert.equal(items[0].effect, "irreversible");
    return false;
  }, "test");
  assert.equal(asked, true);
  assert.equal(result, null);
});

test("empty plans and changes during review block downloads", () => {
  const plan = new Plan();
  const args = { expectedVersion: 0 };
  assert.ok(plan.preview(args).ok);
  for (const { id } of plan.read().checks) {
    plan.setCheck({ id, enabled: false, expectedVersion: plan.read().version });
  }
  assert.equal(plan.exportPlan(args, assert.fail).ok, false);
  assert.equal(plan.exportPlan({ expectedVersion: plan.read().version }, assert.fail).ok, false);
});

test("download contains only the selected checks and no verdict", () => {
  const plan = new Plan();
  plan.setCheck({ id: "privacy", enabled: false, expectedVersion: 0 });
  let saved;
  const result = plan.exportPlan({ expectedVersion: 1 }, (file, text) => {
    assert.equal(file, "assay-plan.json");
    saved = JSON.parse(text);
  });
  assert.ok(result.ok);
  assert.equal(saved.checks.length, 4);
  assert.ok(saved.checks.every(check => check.id !== "privacy"));
  assert.equal(saved.status, "unrun");
  assert.equal("verdict" in saved, false);
});
