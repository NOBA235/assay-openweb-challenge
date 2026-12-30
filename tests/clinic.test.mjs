import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerActions } from "../apps/sandbox-clinic/bridge/bridge-actions.js";
import { detect } from "../apps/assay-site/engine/detectors.js";
import { loadTarget } from "../apps/assay-site/engine/target-loader.js";
import { compileInvariants } from "../apps/assay-site/engine/invariants.js";

test("clinic demonstrates missed consent and attribution without a callable booking", async () => {
  const file = name => readFile(new URL("../apps/sandbox-clinic/" + name, import.meta.url));
  const target = await loadTarget({
    manifest: await file("agent-manifest.json"), network: await file("clinic.network.json"),
    terms: await file("agent-terms.json"),
  });
  const shared = [];
  registerActions({ register: action => shared.push(action) });
  assert.deepEqual(shared.map(a => a.effect), ["read"]);
  const records = shared[0].execute();
  assert.equal(records.simulation, true);
  assert.deepEqual(target.manifest.actions.agentTools, ["get_records"]);
  const rules = compileInvariants(target, { catalog: [records.simulatedAction] });
  for (const family of ["consent", "attribution"]) {
    assert.equal(detect(family, records.missed[family], rules).verdict, "FAIL");
    assert.equal(detect(family, records.corrected[family], rules).verdict, "PASS");
  }
});
