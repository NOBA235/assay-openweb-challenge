import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

for (const name of ["assay", "bakery", "clinic", "hostile"]) {
  const site = name === "assay" ? "assay-site" : "sandbox-" + name;
  const read = file => readFileSync(new URL("../apps/" + site + "/" + file, import.meta.url), "utf8");
  test(site + " protects the entry page and worker while allowing the public protocol", () => {
    const { headers } = JSON.parse(read("vercel.json"));
    const policies = new Map();
    const shared = [];
    for (const rule of headers) {
      for (const { key, value } of rule.headers) {
        assert.notEqual(key.toLowerCase(), "x-frame-options");
        assert.notEqual(key.toLowerCase(), "access-control-allow-credentials");
        if (key === "Content-Security-Policy") policies.set(rule.source, value);
        if (key === "Access-Control-Allow-Origin") {
          assert.equal(value, "*");
          shared.push(rule.source);
        }
      }
    }
    const meta = read("index.html").match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
    for (const route of ["/", "/index.html"]) {
      assert.equal(policies.get(route), meta + "; frame-ancestors 'none'");
      assert.match(policies.get(route), /script-src 'self';/);
    }
    assert.equal(policies.has("/(.*)"), false);
    assert.doesNotMatch(policies.get("/bridge/action-bridge.html"), /frame-ancestors/);
    assert.equal(policies.get("/runtime/sandbox-worker.js"),
      "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'");
    const expected = ["/agent-manifest.json", "/agent-terms.json", "/" + name + ".network.json",
      "/agent-mcp.json", "/links.json", "/.well-known/nsdeploy.json", "/.well-known/nsdeploy-agent.json"];
    if (name === "assay") expected.push("/components/assay-label.js", "/assay-report.json");
    assert.deepEqual(shared.sort(), expected.sort());
  });
}
