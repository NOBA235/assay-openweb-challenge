import test from "node:test";
import assert from "node:assert/strict";
import { zeroPrice } from "../scripts/check-free-otari.mjs";

test("real conformance requires explicit zero input, output and auxiliary rates", () => {
  assert.equal(zeroPrice({ pricing: { prompt: 0, completion: "0.000" } }), true);
  for (const pricing of [undefined, {}, { prompt: 0 }, { prompt: "0", completion: null },
    { prompt: "0", completion: "0", request: 0.01 }, { prompt: 0, completion: "0.00001" }]) {
    assert.equal(zeroPrice({ pricing }), false);
  }
});
