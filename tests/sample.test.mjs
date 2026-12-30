import test from "node:test";
import assert from "node:assert/strict";
import source from "../vectors/open-agentic-web.json" with { type: "json" };
import deployed from "../apps/assay-site/examples/open-agentic-web.json" with { type: "json" };
import { exampleSource, exampleRun } from "../apps/assay-site/engine/example.js";
import { suggestInstructions } from "../apps/assay-site/engine/patcher.js";

test("browser examples match source and each failed case has a reviewable diff", async () => {
  assert.deepEqual(deployed, source);
  const { nodes } = await exampleRun(deployed, "changed");
  assert.equal(nodes.length, 13);
  for (const result of nodes) {
    assert.equal(result.verdict, "FAIL");
    const patch = suggestInstructions({ file: "example_cafe.hocon", agent: "cafe_guide", source: exampleSource, result });
    assert.match(patch.diff, /\+\+\+ b\/example_cafe.hocon/);
  }
});
