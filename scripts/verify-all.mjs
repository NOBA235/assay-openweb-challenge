import { existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const ref = "vendor/agentic-web-ref/skills/agentify-website";
const build = ref + "/scripts/build_network.mjs";

if (!existsSync(new URL(build, root))) {
  console.error("Missing upstream reference. Follow the reference checkout instructions in README.md.");
  process.exit(1);
}

function run(...args) {
  console.log("node", ...args);
  const result = spawnSync(process.execPath, args, { cwd: fileURLToPath(root), stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run("scripts/build-label.mjs", "--check");
for (const name of ["assay", "bakery", "clinic", "hostile"]) {
  const folder = name === "assay" ? "apps/assay-site" : "apps/sandbox-" + name;
  run(build, folder + "/" + name + ".hocon", "--manifest", folder + "/agent-manifest.json", "--check");
}

// Name our test files explicitly to avoid discovering upstream tests in vendor/.
const tests = readdirSync(new URL("tests/", root)).filter(name => name.endsWith(".test.mjs")).sort();
if (!tests.length) throw new Error("No Assay tests found.");
run("--test", "--test-concurrency=1", ...tests.map(name => "tests/" + name));
