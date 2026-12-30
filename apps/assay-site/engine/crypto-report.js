import { freezeTree } from "./bytes.js";
import { compileInvariants } from "./invariants.js";
import { detect } from "./detectors.js";
import { format, curve, algorithm, encoded, summarize, validHashes, chain } from "./report-format.js";

export { canonical, verifyReport } from "./report-format.js";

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
