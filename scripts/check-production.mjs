import { spawnSync } from "node:child_process";
import { join } from "node:path";
import origins from "../deployment/origins.json" with { type: "json" };
import { originsFor, reference, root, sites, upstream } from "./release.mjs";

originsFor(sites.map(name => origins[name]));
const selected = process.argv.slice(2);
if (selected.some(name => !sites.includes(name))) throw new Error("Unknown site name.");
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  !/^CONFORMANCE_|(?:TOKEN|SECRET|API_KEY)$/i.test(name)));

function run(script, ...args) {
  console.log("node", script.slice(root.length).replaceAll("\\", "/"), ...args);
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, env, windowsHide: true,
    encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  if (result.error) throw result.error;
  process.stdout.write(result.stdout);
  if (result.status !== 0) process.exitCode = 1;
  return result.stdout;
}

for (const name of selected.length ? selected : sites) {
  const output = run(join(reference, "conformance/check_site.mjs"), origins[name] + "/");
  // P6 is the upstream Chrome network audit. Require affirmative evidence
  // that a stand-in key reached the expected router and no other destination.
  if (!/^PASS\s+P6 page\.key:/m.test(output) ||
      !output.includes("key went only to the model router (api.otari.ai)")) {
    console.error("No confirmed Otari-only P6 result for", name);
    process.exitCode = 1;
  }
  if (name !== "assay") {
    for (const [from, to] of [["assay", name], [name, "assay"]]) {
      run(join(upstream, "check_partner.mjs"), origins[to] + "/" + to, "--origin", origins[from]);
    }
  }
}
