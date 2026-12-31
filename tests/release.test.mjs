import test from "node:test";
import assert from "node:assert/strict";
import { hosting, originsFor, rewrite, sites } from "../scripts/release.mjs";
import config from "../apps/assay-site/vercel.json" with { type: "json" };

const origins = sites.map(site => "https://" + site + ".example");
test("the production default overrides wildcard CORS while public artifacts remain shared", () => {
  const { headers } = JSON.parse(hosting(structuredClone(config), origins[0]));
  const cors = path => headers.filter(rule => rule.source === "/(.*)" || rule.source === path)
    .flatMap(rule => rule.headers).filter(h => h.key === "Access-Control-Allow-Origin").at(-1).value;
  assert.equal(cors("/bridge/action-bridge.html"), origins[0]);
  assert.equal(cors("/site.js"), origins[0]);
  assert.equal(cors("/agent-manifest.json"), "*");
});
test("the release uses distinct bare HTTPS origins", () => {
  for (const value of ["https://bakery.example", "http://assay.example", "https://user@assay.example",
    "https://assay.example/", "https://assay.example?query", "https://evil.localhost", "https://assay.example#hash"]) {
    assert.throws(() => originsFor([value, ...origins.slice(1)]));
  }
  assert.throws(() => originsFor(origins.slice(0, 3)));
});

test("the origin map preserves partner paths and never changes other hosts", () => {
  const map = originsFor(origins);
  for (const [i, name] of sites.entries()) {
    assert.equal(rewrite("http://127.0.0.1:808" + i + "/" + name, map), origins[i] + "/" + name);
  }
  assert.equal(rewrite("https://api.otari.ai", map), "https://api.otari.ai");
});
