import test from "node:test";
import assert from "node:assert/strict";
import { readMenu, registerActions, reserve } from "../apps/sandbox-bakery/site-actions.js";
import { registerActions as bridge } from "../apps/sandbox-bakery/bridge/bridge-actions.js";
import { ActionRegistry } from "../apps/sandbox-bakery/runtime/actions.js";

test("bakery reservations require a current menu and runtime approval, and stay local", async () => {
  const registry = new ActionRegistry();
  const scope = { base: "http://127.0.0.1:8081/", network: "bakery" };
  registerActions({ register: entry => registry.register(scope, entry) });
  const [read, entry] = [...registry.entries.values()];
  assert.equal(read.execute().loaves.length, 3);
  assert.equal(entry.effect, "irreversible");
  const args = { loaf: "rye", expectedVersion: 0 };
  assert.equal(reserve({ ...args, expectedVersion: 1 }).ok, false);
  assert.equal(reserve({ ...args, loaf: "unknown" }).ok, false);
  const plan = [{ entry, args }];
  assert.equal(await registry.execute(plan, () => false, "decline"), null);
  assert.equal(readMenu().reservation, null);
  await registry.execute(plan, () => true, "confirm");
  assert.equal(readMenu().reservation, "Caraway rye");
  assert.equal(readMenu().version, 1);
  assert.equal(reserve(args).ok, false);
  const shared = [];
  bridge({ register: action => shared.push(action) });
  assert.deepEqual(shared.map(action => action.name), ["get_menu"]);
  assert.ok(!("reservation" in shared[0].execute()));
});
