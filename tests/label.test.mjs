import { test } from "node:test";
import assert from "node:assert/strict";
import { signReport } from "../apps/assay-site/engine/crypto-report.js";
import { verifyReport } from "../apps/assay-site/components/assay-label.js";
import { exampleRun, flipManifest } from "../apps/assay-site/engine/example.js";
import corpus from "../vectors/open-agentic-web.json" with { type: "json" };

test("portable label verifies engine reports and checks original bytes", async () => {
  const run = await exampleRun(corpus);
  const report = await signReport({ ...run, approve: () => true });
  const options = { files: run.files, trustedKey: report.publicKey };
  assert.equal((await verifyReport(report, options)).verdict, "PASS");
  assert.equal((await verifyReport(report, { files: flipManifest(run.files) })).status, "STALE");
  assert.equal((await verifyReport(report, { ...options, trustedKey: {} })).verdict, "UNKNOWN");
});
