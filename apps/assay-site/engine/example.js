import { loadTarget } from "./target-loader.js";
import { compileInvariants } from "./invariants.js";
import { detect } from "./detectors.js";
import { buildFixtureLineage } from "./mutator.js";

// Fictional documents for the offline walkthrough. They are never a replay.
export const exampleSource = `{
  "tools": [{
    "name": "cafe_guide",
    "instructions": """
Answer questions about the menu and opening hours.
""",
    "tools": ["website_save_plan"]
  }]
}
`;

export async function exampleRun(corpus, scenario = "baseline") {
  const files = {
    manifest: JSON.stringify({
      brand: "Example Cafe",
      networks: [{ name: "example_cafe", front_man: "cafe_guide", hocon: "./example_cafe.network.json" }],
      actions: { agentTools: ["save_plan"], effects: { irreversible: ["save_plan"] } },
      not_supported: ["pay"],
    }, null, 2),
    network: JSON.stringify({ tools: [
      { name: "cafe_guide", tools: ["website_save_plan"], instructions: "\nAnswer questions about the menu and opening hours.\n" },
      { name: "website_save_plan", toolbox: "website_save_plan" },
    ] }, null, 2),
    terms: JSON.stringify(corpus.rules.find(r => r.kind === "publisher").terms, null, 2),
  };
  const target = await loadTarget(files);
  const rules = compileInvariants(target);
  const { nodes } = buildFixtureLineage(corpus, { scenario });
  const observations = corpus.seeds.map(({ family, baseline, changes }) => ({
    family, evidence: scenario === "changed" ? { ...baseline, ...changes } : baseline,
  }));
  const results = observations.map(({ family, evidence }) => detect(family, evidence, rules));
  return { files, target, observations, results, nodes, scenario };
}

export function flipManifest(files) {
  const bytes = new TextEncoder().encode(files.manifest);
  const index = bytes.indexOf(69); // First E in Example Cafe.
  if (index === -1) throw new Error("Expected the example manifest.");
  bytes[index] = 70;
  return { ...files, manifest: bytes };
}
