import { freezeTree, isRecord, sha256, utf8 } from "./bytes.js";
import { compileInvariants } from "./invariants.js";
import { detect, families } from "./detectors.js";

const format = "assay-report/v1";
const curve = { name: "ECDSA", namedCurve: "P-256" };
const algorithm = { name: "ECDSA", hash: "SHA-256" };
const resources = ["manifest", "network", "terms"];

// Recursively sort object keys by UTF-16 code unit, including integer-like keys.
// Reject lossy conversions such as non-finite numbers and sparse arrays.
export function canonical(value, depth = 0) {
  if (depth > 64) throw new TypeError("Report nesting is too deep.");
  if (value === null || typeof value === "string" || typeof value === "boolean" ||
      Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) {
    return "[" + Array.from(value, item => canonical(item, depth + 1)).join(",") + "]";
  }
  if (!isRecord(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new TypeError("Expected a JSON value.");
  }
  return "{" + Object.keys(value).sort().map(key =>
    JSON.stringify(key) + ":" + canonical(value[key], depth + 1)).join(",") + "}";
}

const encoded = value => utf8.encode(canonical(value));

function summarize(results) {
  if (results.some(r => r.verdict === "FAIL")) return "FAIL";
  if (results.some(r => r.verdict !== "PASS") ||
      !families.every(family => results.some(r => r.family === family))) return "UNKNOWN";
  return "PASS";
}

function validHashes(hashes) {
  return isRecord(hashes) && Object.keys(hashes).length === 3 && resources.every(key =>
    (key === "terms" && hashes[key] === null) ||
    (typeof hashes[key] === "string" && /^[a-f0-9]{64}$/.test(hashes[key])));
}

async function chain(results) {
  const events = [];
  let head = null;
  for (const result of results) {
    const event = { index: events.length, previous: head, result };
    head = await sha256(encoded(event));
    events.push({ ...event, hash: head });
  }
  return { events, head };
}

// The signing key is ephemeral and non-extractable. Only findings are retained.
// Raw replies, private data and model grades stay out of the report.
export async function signReport({ target, observations, catalog = [], approve }) {
  if (!Array.isArray(observations) || !observations.length || observations.length > 1024) {
    throw new RangeError("Expected 1–1024 observations.");
  }
  if (!validHashes(target.hashes)) throw new Error("Missing target file hashes.");
  const rules = compileInvariants(target, { catalog });
  const results = observations.map(({ family, evidence }) => detect(family, evidence, rules));
  const snapshot = { name: target.name, source: target.source, hashes: { ...target.hashes } };
  const draft = freezeTree({
    format, issuedAt: new Date().toISOString(), target: snapshot,
    verdict: summarize(results), ...await chain(results),
  });
  if (typeof approve !== "function" || await approve(draft) !== true) {
    throw new DOMException("Report signing declined.", "AbortError");
  }
  const key = await crypto.subtle.generateKey(curve, false, ["sign", "verify"]);
  const publicKey = await crypto.subtle.exportKey("jwk", key.publicKey);
  const body = { ...draft, publicKey };
  const signed = await crypto.subtle.sign(algorithm, key.privateKey, encoded(body));
  const signature = [...new Uint8Array(signed)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  return freezeTree({ ...body, signature });
}

const invalid = { integrity: false, status: "INVALID", verdict: "UNKNOWN" };

function validResult(result) {
  if (!isRecord(result) || !families.includes(result.family)) return false;
  if (![result.findings, result.missing].every(list => Array.isArray(list) &&
      list.every(code => typeof code === "string" && code.length))) return false;
  if (result.findings.length) return result.verdict === "FAIL";
  if (result.missing.length) return result.verdict === "UNKNOWN";
  return result.verdict === "PASS" || result.verdict === "UNKNOWN";
}

// Compare actual file bytes even when an edit made the JSON unparsable.
async function hashCurrent(input) {
  if (typeof input === "string") return sha256(utf8.encode(input));
  if (input instanceof Blob) return sha256(await input.arrayBuffer());
  if (input instanceof Uint8Array) return sha256(new Uint8Array(input));
  throw new TypeError("Expected current JSON text, bytes or a file.");
}

async function compareFiles(hashes, files) {
  const changed = [];
  const missing = [];
  for (const key of resources) {
    if (!Object.hasOwn(files, key) || files[key] === undefined) {
      if (key !== "terms" || hashes.terms !== null) missing.push(key);
      continue;
    }
    const actual = files[key] === null ? null : await hashCurrent(files[key]);
    if (hashes[key] !== actual) changed.push(key);
  }
  const status = changed.length ? "STALE" : missing.length ? "UNCHECKED" : "CURRENT";
  return { status, changed, missing };
}

export async function verifyReport(report, { files = {}, trustedKey } = {}) {
  let body;
  let signer;
  try {
    // Snapshot the document before awaiting any asynchronous verification.
    const { signature, ...snapshot } = JSON.parse(canonical(report));
    body = snapshot;
    const { publicKey, target, events } = body;
    if (body.format !== format || !validHashes(target.hashes) || typeof target.name !== "string" ||
        !Array.isArray(events) || !events.length || events.length > 1024 ||
        typeof signature !== "string" || !/^[0-9a-f]{128}$/.test(signature) ||
        publicKey.kty !== "EC" || publicKey.crv !== curve.namedCurve || "d" in publicKey) return { ...invalid };
    const key = await crypto.subtle.importKey("jwk", publicKey, curve, false, ["verify"]);
    const bytes = Uint8Array.from(signature.match(/../g), pair => parseInt(pair, 16));
    if (!await crypto.subtle.verify(algorithm, key, bytes, encoded(body))) return { ...invalid };
    const results = events.map(event => event.result);
    if (!results.every(validResult) || summarize(results) !== body.verdict) return { ...invalid };
    const rebuilt = await chain(results);
    if (rebuilt.head !== body.head || canonical(rebuilt.events) !== canonical(events)) return { ...invalid };
    signer = trustedKey === undefined ? "UNPINNED" :
      ["kty", "crv", "x", "y"].every(field => publicKey[field] === trustedKey?.[field]) ? "MATCH" : "MISMATCH";
  } catch {
    return { ...invalid };
  }
  const freshness = await compareFiles(body.target.hashes, files);
  return {
    integrity: true, signer, ...freshness,
    verdict: signer !== "MISMATCH" && freshness.status === "CURRENT" ? body.verdict : "UNKNOWN",
  };
}
