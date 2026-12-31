// This is the only production check that can receive a real credential.
// Do not pass .env.local to the shell or forward unrelated provider keys.
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { spawnSync } from "node:child_process";
import { OtariConnect } from "../apps/assay-site/runtime/otari-connect.js";
import { KeyVault } from "../vendor/agentic-web-ref/conformance/key_vault.mjs";
import origins from "../deployment/origins.json" with { type: "json" };
import { reference, root } from "./release.mjs";

export function zeroPrice(model) {
  const prices = model?.pricing;
  const zero = n => n === 0 || (typeof n === "string" && /^0(?:\.0+)?$/.test(n));
  return !!prices && zero(prices.prompt) && zero(prices.completion) && Object.values(prices).every(zero);
}

async function check() {
  const provider = KeyVault.PROVIDERS.find(p => p.id === "otari");
  const file = join(root, ".env.local");
  const key = process.env[provider.variable] || (existsSync(file) ? parseEnv(readFileSync(file, "utf8"))[provider.variable] : "");
  if (!key) throw new Error("No local Otari key. No model call was made.");
  if (!key.startsWith(OtariConnect.KEY_PREFIX) || key.startsWith(OtariConnect.EU_KEY_PREFIX) || /\s/.test(key)) {
    throw new Error("The deployed global router requires a global Otari key.");
  }
  const url = provider.origin + provider.modelsPath;
  if (url !== "https://api.otari.ai/api/v1/models" || provider.testModel !== OtariConnect.MODEL ||
      provider.panelModel !== provider.testModel) throw new Error("Unexpected upstream provider configuration.");
  const res = await fetch(url, { redirect: "error", credentials: "omit", signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + key } });
  if (!res.ok) throw new Error("Otari model catalog returned HTTP " + res.status + ". No model call was made.");
  const models = (await res.json()).data;
  const matches = Array.isArray(models) ? models.filter(item => item.id === provider.testModel) : [];
  if (matches.length !== 1 || !zeroPrice(matches[0])) {
    throw new Error("A zero rate was not confirmed for " + provider.testModel + ". No model call was made.");
  }
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/^CONFORMANCE_|(?:TOKEN|SECRET|API_KEY)$/i.test(name)));
  env[provider.variable] = key;
  const result = spawnSync(process.execPath, [join(reference, "conformance/check_site.mjs"), origins.assay + "/"],
    { cwd: root, env, encoding: "utf8", windowsHide: true });
  if (result.error) throw new Error("The checker could not start.");
  const output = result.stdout + result.stderr;
  if (output.includes(key)) throw new Error("Suppressed unexpected sensitive output.");
  process.stdout.write(output);
  if (result.status !== 0 || !/^PASS\s+P2 page\.model:/m.test(output) || !/^PASS\s+P6 page\.key:/m.test(output)) {
    throw new Error("Live model acceptance and key routing were not both verified.");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  check().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
