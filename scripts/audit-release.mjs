import { readFileSync } from "node:fs";
import { join } from "node:path";
import { strict as assert } from "node:assert";
import { sites, folder, stage } from "./release.mjs";
import origins from "../deployment/origins.json" with { type: "json" };

const release = stage(sites.map(name => origins[name]));

// Retry interrupted static GETs only. Never retry failed assertions or
// provider calls. No request in this script carries credentials.
async function readStatic(url, caller) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20000),
        headers: { Origin: caller } });
      assert.equal(response.status, 200, url + " HTTP status");
      return { response, bytes: Buffer.from(await response.arrayBuffer()) };
    } catch (error) {
      if (attempt >= 3 || !["ECONNRESET", "UND_ERR_SOCKET", "ETIMEDOUT"].includes(error.cause?.code)) throw error;
      console.warn("Retrying interrupted GET", url);
    }
  }
}

for (const name of sites) {
  const origin = origins[name];
  const local = path => readFileSync(join(release, folder(name), path === "/" ? "index.html" : path));
  const rules = JSON.parse(local("vercel.json")).headers;
  const paths = new Set(["/", "/site.js", "/site-actions.js", "/bridge/bridge-actions.js",
    "/bridge/agent-manifest.json", "/runtime/index.js"]);
  for (const { source } of rules) {
    if (!["/(.*)", "/assay-report.json"].includes(source)) paths.add(source);
  }
  if (name === "assay") {
    for (const path of ["/models.js", "/lab.js", "/engine/model-runner.js", "/engine/otari-pricing.js",
      "/examples/open-agentic-web.json"]) paths.add(path);
  }
  for (const path of paths) {
    const url = origin + path;
    const { response, bytes } = await readStatic(url, name === "assay" ? origins.bakery : origins.assay);
    assert.ok(bytes.equals(local(path)), url + " release bytes differ");
    const expected = new Map();
    for (const rule of rules) {
      if (rule.source !== "/(.*)" && rule.source !== path) continue;
      for (const { key, value } of rule.headers) expected.set(key, value);
    }
    for (const [key, value] of expected) {
      assert.equal(response.headers.get(key), value, url + " " + key);
    }
    assert.equal(response.headers.has("access-control-allow-credentials"), false, url);
    if (path.startsWith("/bridge/")) {
      assert.equal(response.headers.has("x-frame-options"), false, url);
      assert.doesNotMatch(response.headers.get("content-security-policy") ?? "", /frame-ancestors/i);
    }
  }
  console.log("OK:", origin, paths.size, "HTTPS responses matched release bytes and headers.");
}
