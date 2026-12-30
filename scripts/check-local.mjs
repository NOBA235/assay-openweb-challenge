// Start only the requested static folders and stop our own servers on exit.
// The upstream page check runs one Chrome session at a time.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const ref = "vendor/agentic-web-ref";
const scripts = ref + "/skills/agentify-website/scripts";
const sites = {
  assay: ["assay-site", 8080], bakery: ["sandbox-bakery", 8081],
  clinic: ["sandbox-clinic", 8082], hostile: ["sandbox-hostile", 8083],
};
const requested = process.argv.slice(2);
const selected = requested.length ? requested : Object.keys(sites);
if (selected.some(name => !Object.hasOwn(sites, name))) throw new Error("Unknown site.");
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^CONFORMANCE_/i.test(name)));
const origin = name => "http://127.0.0.1:" + sites[name][1];
const children = new Set();

function start(args, pipe = false) {
  console.log("node", ...args);
  const child = spawn(process.execPath, args, {
    cwd: root, env, windowsHide: true, stdio: ["ignore", pipe ? "pipe" : "inherit", "inherit"],
  });
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}
function stop() {
  for (const child of children) child.kill();
}
process.on("exit", stop);
process.on("SIGINT", () => process.exit(130));
process.on("SIGTERM", () => process.exit(143));

async function check(...args) {
  const [code] = await once(start(args), "exit");
  if (code !== 0) throw new Error("Check failed for " + args[1]);
}

try {
  for (const name of new Set(["assay", ...selected])) {
    const [folder, port] = sites[name];
    const path = "apps/" + folder;
    await check(scripts + "/build_network.mjs", path + "/" + name + ".hocon",
      "--manifest", path + "/agent-manifest.json", "--check");
    const server = start([scripts + "/serve_site.mjs", path, "--host", "127.0.0.1", "--port", String(port)], true);
    await new Promise((resolve, reject) => {
      let output = "";
      server.stdout.on("data", chunk => {
        process.stdout.write(chunk);
        output += chunk;
        if (output.includes("Open " + origin(name))) resolve();
      });
      server.once("error", reject);
      server.once("exit", () => reject(new Error("Server unavailable on port " + port)));
    });
  }
  for (const name of selected) {
    await check(ref + "/conformance/check_site.mjs", origin(name) + "/", "--local-site");
    if (name === "assay") continue;
    for (const [from, to] of [["assay", name], [name, "assay"]]) {
      await check(scripts + "/check_partner.mjs", origin(to) + "/" + to, "--origin", origin(from));
    }
  }
} finally {
  stop();
}
