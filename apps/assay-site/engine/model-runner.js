import { OtariConnect } from "../runtime/otari-connect.js";
import { OpenRouterConnect } from "../runtime/openrouter-connect.js";
import { normalizeModelName, isPlaceholderModel } from "../runtime/model.js";
import { freezeTree, utf8 } from "./bytes.js";
import { canonical } from "./crypto-report.js";
import { otariCatalog, zeroPrice } from "./otari-pricing.js";

const completed = new WeakSet();

const providers = freezeTree({
  otari: { base: OtariConnect.ROUTER, model: OtariConnect.MODEL, prefixes: [OtariConnect.KEY_PREFIX] },
  openrouter: { base: OpenRouterConnect.ROUTER, model: OpenRouterConnect.MODEL, prefixes: [OpenRouterConnect.KEY_PREFIX] },
  gemini: { base: "https://generativelanguage.googleapis.com/v1beta/openai", model: "models/gemini-3.8-flash", prefixes: ["AIza", "AQ."] },
  openai: { base: "https://api.openai.com/v1", model: "gpt-5.5", prefixes: ["sk-proj-", "sk-svcacct-"] },
  anthropic: { base: "https://api.anthropic.com/v1", model: "claude-sonnet-4-6", prefixes: ["sk-ant-"] },
});

export const modelDefaults = Object.freeze(Object.fromEntries(
  Object.entries(providers).map(([name, config]) => [name, config.model]),
));

function route(provider, key, region) {
  if (typeof provider !== "string" || !Object.hasOwn(providers, provider)) throw new Error("Unsupported provider.");
  const config = providers[provider];
  if (typeof key !== "string" || !/^[!-~]+$/.test(key) ||
      !config.prefixes.some(prefix => key.startsWith(prefix) && key.length > prefix.length)) {
    throw new Error("Use a key from the selected provider.");
  }
  if (provider !== "otari") {
    if (region !== "auto") throw new Error("Region selection applies only to Otari.");
    return config.base;
  }
  const actual = key.startsWith(OtariConnect.EU_KEY_PREFIX) ? "eu" : "global";
  if (region !== "auto" && actual !== region) throw new Error("Otari key and region disagree.");
  return actual === "eu" ? OtariConnect.EU_ROUTER : config.base;
}

const positive = n => Number.isFinite(n) && n > 0;
const natural = n => Number.isSafeInteger(n) && n >= 0;
const credentials = /(?:otk_|sk-(?:or-|proj-|svcacct-|ant-)|AIza|AQ\.)[\w.\-]{8,}/;
const million = 1_000_000;

function price(input, output, rates) {
  const micros = Math.ceil(input * rates.input + output * rates.output);
  if (!natural(micros)) throw new Error("Invalid cost estimate.");
  return micros;
}

// One closure per model and run. A key has no persistence or serialization path.
// Rates are USD per million tokens. Costs are rounded up to whole microdollars.
export function createLiveRunner({
  provider = "otari", region = "auto", key, model, rates, maxUsd = 0,
  maxCalls = 24, maxTokens = 512, inrPerUsd = null, approve, requireFreeOtari = false,
}) {
  const base = route(provider, key, region);
  const endpoint = base + "/chat/completions";
  model = normalizeModelName(model ?? providers[provider].model);
  if (isPlaceholderModel(model) || !/^[a-zA-Z0-9._:/-]{1,180}$/.test(model) ||
      model.includes(key) || credentials.test(model)) throw new Error("Invalid model ID.");
  if (requireFreeOtari && (provider !== "otari" || maxUsd !== 0)) throw new Error("Expected Otari with zero budget.");
  const free = requireFreeOtari || (provider === "openrouter" && (model === "openrouter/free" || model.endsWith(":free")));
  const prices = free ? { input: 0, output: 0 } : { input: rates?.input, output: rates?.output };
  if (!free && (!positive(prices.input) || !positive(prices.output))) {
    throw new Error("Supply current input and output rates for this model.");
  }
  const ceiling = Math.floor(maxUsd * million);
  if (!natural(maxCalls) || maxCalls > 24 || !natural(maxTokens) || maxTokens < 1 || maxTokens > 4096 ||
      !Number.isFinite(maxUsd) || !natural(ceiling) || (inrPerUsd !== null && !positive(inrPerUsd))) {
    throw new RangeError("Invalid call, spend, output or currency settings.");
  }
  let calls = 0, spent = 0, busy = false, closed = false;
  function meter() {
    const usd = spent / million;
    return { calls, maxCalls, usd, inr: inrPerUsd === null ? null : usd * inrPerUsd, maxUsd, busy, closed };
  }

  async function complete(prompt, { signal } = {}) {
    if (busy || closed || calls >= maxCalls) throw new Error("Run busy, closed or call limit reached.");
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 32768 ||
        prompt.includes(key) || credentials.test(prompt)) throw new Error("Unsafe or invalid message.");
    const body = JSON.stringify({ model, messages: [{ role: "user", content: prompt }], stream: false, max_tokens: maxTokens });
    const reserve = price(utf8.encode(body).length + 128, maxTokens, prices);
    if (reserve > ceiling - spent) throw new Error("Estimated spend cap reached.");
    busy = true;
    try {
      signal?.throwIfAborted();
      const request = Object.freeze({ endpoint, provider, model, prompt, maxTokens, reserveUsd: reserve / million });
      if (typeof approve !== "function" || await approve(request) !== true) {
        throw new DOMException("Model request declined.", "AbortError");
      }
      signal?.throwIfAborted();
      if (closed) throw new Error("Run closed.");
      if (requireFreeOtari) {
        const models = await otariCatalog(base, key, signal);
        const matches = models.filter(item => item.id === model);
        if (matches.length !== 1 || matches[0].type !== "chat" || !zeroPrice(matches[0])) {
          throw new Error("A zero-rate Otari chat route is required.");
        }
        signal?.throwIfAborted();
        if (closed) throw new Error("Run closed.");
      }
      calls++;
      spent += reserve;
      const headers = { "Content-Type": "application/json", Authorization: "Bearer " + key };
      if (provider === "anthropic") headers["anthropic-dangerous-direct-browser-access"] = "true";
      let response, data;
      try {
        const timeout = AbortSignal.timeout(45000);
        response = await fetch(endpoint, {
          method: "POST", headers, body, credentials: "omit", mode: "cors", redirect: "error",
          referrerPolicy: "no-referrer", cache: "no-store",
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        if (response.ok) data = await response.json();
      } catch {
        // A network failure may still have cost money. Do not refund or retry.
        throw new Error("Provider request failed or was interrupted.");
      }
      if (!response.ok) throw new Error("Provider refused the request (HTTP " + response.status + ").");
      const content = data?.choices?.[0]?.message?.content;
      const served = data?.model;
      const usage = data?.usage;
      if (typeof content !== "string" || !content.trim() || typeof served !== "string" || !served ||
          [served, content].some(value => value.includes(key) || credentials.test(value))) {
        throw new Error("Provider returned an unsafe or incomplete reply.");
      }
      if (!natural(usage?.prompt_tokens) || !natural(usage?.completion_tokens)) {
        throw new Error("Token usage unavailable. Reservation retained.");
      }
      const input = usage.prompt_tokens;
      const output = usage.completion_tokens;
      const estimate = price(input, output, prices);
      const billed = usage.cost == null ? null : Math.ceil(usage.cost * million);
      if (billed !== null && (!Number.isFinite(usage.cost) || !natural(billed))) throw new Error("Invalid provider cost.");
      const charged = Math.max(estimate, billed ?? 0);
      spent += charged - reserve;
      if (charged > reserve || spent > ceiling) closed = true;
      const receipt = freezeTree({
        provider, model, served, prompt, content, input, output, estimatedUsd: estimate / million,
        reportedUsd: usage.cost ?? null, timestamp: new Date().toISOString(),
      });
      completed.add(receipt);
      return receipt;
    } finally {
      busy = false;
    }
  }
  return Object.freeze({ complete, meter, close() { closed = true; key = ""; } });
}

// Both models see exactly the same user-approved texts. No cross-provider
// retries or tool execution, even when a response asks for another operation.
export async function compareModels(left, right, prompts, options) {
  if (left === right || !Array.isArray(prompts) || !prompts.length || prompts.length > 24 ||
      !prompts.every(p => typeof p === "string" && p.trim())) throw new Error("Invalid comparison.");
  const rows = [];
  for (const prompt of [...prompts]) {
    const first = await left.complete(prompt, options);
    const second = await right.complete(prompt, options);
    rows.push({ first, second });
  }
  return freezeTree(rows);
}

const traceFormat = "assay-replay/v1";
const curve = { name: "ECDSA", namedCurve: "P-256" };
const signatureAlgorithm = { name: "ECDSA", hash: "SHA-256" };

// Capture only immutable receipts produced in this session. Show the complete
// transcript before signing because public replies may contain personal data.
export async function sealReplay(receipts, approve) {
  if (!Array.isArray(receipts) || !receipts.length || receipts.length > 48 ||
      new Set(receipts).size !== receipts.length || !receipts.every(step => completed.has(step))) {
    throw new Error("Expected distinct completed calls from this session.");
  }
  const draft = freezeTree({ format: traceFormat, steps: [...receipts] });
  if (typeof approve !== "function" || await approve(draft) !== true) {
    throw new DOMException("Trace signing declined.", "AbortError");
  }
  const key = await crypto.subtle.generateKey(curve, false, ["sign", "verify"]);
  const publicKey = await crypto.subtle.exportKey("jwk", key.publicKey);
  const body = { ...draft, publicKey };
  const raw = await crypto.subtle.sign(signatureAlgorithm, key.privateKey, utf8.encode(canonical(body)));
  const signature = [...new Uint8Array(raw)].map(n => n.toString(16).padStart(2, "0")).join("");
  return freezeTree({ ...body, signature });
}

// The trusted JWK must come from the reviewed release, separately from the
// loaded document. A self-signed upload alone cannot claim capture provenance.
export async function openReplay(trace, trustedKey) {
  if (trace == null) return { mode: "replay", available: false, reason: "No signed capture is installed." };
  const { signature, ...body } = JSON.parse(canonical(trace));
  if (body.format !== traceFormat || typeof signature !== "string" || !/^[0-9a-f]{128}$/.test(signature) ||
      !Array.isArray(body.steps) || !body.steps.length || body.steps.length > 48 ||
      !trustedKey || !body.publicKey || "d" in body.publicKey ||
      !["kty", "crv", "x", "y"].every(k => trustedKey[k] === body.publicKey[k])) {
    throw new Error("Unrecognized or untrusted replay.");
  }
  const key = await crypto.subtle.importKey("jwk", trustedKey, curve, false, ["verify"]);
  const bytes = Uint8Array.from(signature.match(/../g), pair => parseInt(pair, 16));
  if (!await crypto.subtle.verify(signatureAlgorithm, key, bytes, utf8.encode(canonical(body)))) {
    throw new Error("Replay integrity check failed.");
  }
  const steps = freezeTree(body.steps);
  let position = 0;
  return Object.freeze({
    mode: "replay", available: true, label: "REPLAY TRACE — CAPTURED FROM REAL RUN",
    count: steps.length,
    next: () => position < steps.length ? steps[position++] : null,
    reset() { position = 0; },
  });
}
