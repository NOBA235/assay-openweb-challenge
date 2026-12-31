import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, lstatSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const sites = ["assay", "bakery", "clinic", "hostile"];
export const folder = name => name === "assay" ? "assay-site" : "sandbox-" + name;
export const reference = join(root, "vendor/agentic-web-ref");
export const upstream = join(reference, "skills/agentify-website/scripts");

export function originsFor(values) {
  if (!Array.isArray(values) || values.length !== 4 ||
      values.some(value => typeof value !== "string" ||
        !/^https:\/\/(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(value) ||
        new URL(value).origin !== value || value.endsWith(".localhost")) ||
      new Set(values).size !== sites.length) {
    throw new Error("Provide four distinct HTTPS origins without paths in order: assay bakery clinic hostile.");
  }
  return Object.fromEntries(sites.map((name, i) => [name, values[i]]));
}

export function rewrite(text, origins) {
  return text.replace(/http:\/\/127\.0\.0\.1:808([0-3])\b/g, (_, index) => origins[sites[index]])
    .replace("Only the three local sandboxes", "Only the three approved sandboxes");
}

export function hosting(config, origin) {
  // Vercel otherwise adds wildcard CORS to all static responses. The named
  // protocol files below this default keep their explicit wildcard overrides.
  const defaults = config.headers.find(rule => rule.source === "/(.*)");
  defaults.headers.push({ key: "Access-Control-Allow-Origin", value: origin });
  return JSON.stringify(config, null, 2) + "\n";
}

// Start with a new directory for every build, outside the web roots. The
// tracked-file list excludes local keys, CLI links and unreviewed downloads.
export function stage(values) {
  const origins = originsFor(values);
  const base = join(root, ".assay-build");
  mkdirSync(base, { recursive: true });
  const release = mkdtempSync(join(base, "release-"));
  const tracked = execFileSync("git", ["-c", "safe.directory=" + resolve(root).replaceAll("\\", "/"),
    "ls-files", "-z", "--", "apps"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
  for (const name of sites) {
    const prefix = "apps/" + folder(name) + "/";
    const target = join(release, folder(name));
    for (const path of tracked.filter(path => path.startsWith(prefix))) {
      const relative = path.slice(prefix.length);
      if (/(^|\/)\.(?!well-known\/)/.test(relative) || !lstatSync(join(root, path)).isFile()) {
        throw new Error("Unexpected web asset " + relative);
      }
      const dest = join(target, relative);
      mkdirSync(dirname(dest), { recursive: true });
      const data = readFileSync(join(root, path));
      const editable = ["agent-manifest.json", "index.html", "assay.hocon", "site-actions.js",
        "bridge/bridge-actions.js", "vercel.json"].includes(relative);
      const content = editable ? rewrite(data.toString("utf8"), origins) : data;
      writeFileSync(dest, relative === "vercel.json" ? hosting(JSON.parse(content), origins[name]) : content);
    }
    const args = [join(upstream, "build_network.mjs"), join(target, name + ".hocon"),
      "--manifest", join(target, "agent-manifest.json")];
    for (const extra of [[], ["--check"]]) {
      execFileSync(process.execPath, [...args, ...extra], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
    }
    const read = file => readFileSync(join(target, file), "utf8");
    const peers = name === "assay" ? values.slice(1) : [];
    const callers = peers.length ? peers : [origins.assay];
    const manifest = JSON.parse(read("agent-manifest.json"));
    if (JSON.stringify(manifest.allowed_peers) !== JSON.stringify(peers) ||
        callers.some(origin => !read("bridge/bridge-actions.js").includes('"' + origin + '"')) ||
        peers.some(origin => !["assay.network.json", "index.html", "vercel.json", "site-actions.js"]
          .every(path => read(path).includes(origin)))) throw new Error("Inconsistent origins for " + name);
    for (const path of tracked.filter(path => path.startsWith(prefix) && !path.startsWith(prefix + "runtime/"))) {
      if (/http:\/\/(localhost|127\.0\.0\.1):808\d/.test(read(path.slice(prefix.length)))) {
        throw new Error("Loopback URL remains in " + path);
      }
    }
    console.log("Built and checked", name, origins[name]);
  }
  writeFileSync(join(release, "origins.json"), JSON.stringify(origins, null, 2) + "\n");
  return release;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log("Release directory", stage(process.argv.slice(2)));
}
