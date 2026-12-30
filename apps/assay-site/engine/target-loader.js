import { freezeTree, isRecord, sha256, utf8 } from "./bytes.js";

const limit = 2 * 1024 * 1024;
const decoder = new TextDecoder("utf-8", { fatal: true });

function checkSize(size) {
  if (size > limit) throw new RangeError("Each JSON file must be at most 2 MiB.");
}

async function readFile(input, kind) {
  let bytes;
  if (typeof input === "string") {
    checkSize(input.length);
    bytes = utf8.encode(input);
  } else if (input instanceof Blob) {
    checkSize(input.size);
    bytes = new Uint8Array(await input.arrayBuffer());
  } else if (input instanceof Uint8Array) {
    checkSize(input.length);
    bytes = new Uint8Array(input);
  } else {
    throw new TypeError("Supply " + kind + " as JSON text, a file or bytes.");
  }
  checkSize(bytes.length);
  let value;
  try {
    value = JSON.parse(decoder.decode(bytes));
  } catch {
    throw new SyntaxError("Invalid UTF-8 JSON in " + kind + ".");
  }
  if (!isRecord(value)) throw new TypeError(kind + " must be a JSON object.");
  return { value, digest: await sha256(bytes) };
}

function selectNetwork(manifest, name) {
  const list = manifest.networks;
  if (!Array.isArray(list)) throw new Error("Missing manifest networks.");
  const matches = list.filter(n => isRecord(n) && (name === undefined || n.name === name));
  if (matches.length !== 1) throw new Error("Select exactly one declared network by name.");
  const [entry] = matches;
  if (![entry.name, entry.front_man, entry.hocon].every(s => typeof s === "string" && s.trim())) {
    throw new Error("Incomplete network declaration.");
  }
  return entry;
}

async function assemble(manifest, entry, networkInput, termsInput, source) {
  const network = await readFile(networkInput, "network");
  const terms = termsInput == null ? null : await readFile(termsInput, "terms");
  if (!Array.isArray(network.value.tools) ||
      !network.value.tools.some(t => t?.name === entry.front_man && !t.toolbox)) {
    throw new Error("Network does not contain its declared front agent.");
  }
  return freezeTree({
    source, name: entry.name, front: entry.front_man,
    manifest: manifest.value, network: network.value, terms: terms?.value ?? null,
    hashes: { manifest: manifest.digest, network: network.digest, terms: terms?.digest ?? null },
  });
}

// Pasted text hashes its UTF-8 representation. File uploads preserve the original bytes.
export async function loadTarget({ manifest, network, terms, name }) {
  const file = await readFile(manifest, "manifest");
  return assemble(file, selectNetwork(file.value, name), network, terms, null);
}

function publicJson(url, origin) {
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
      (origin && url.origin !== origin) || !url.pathname.endsWith(".json")) {
    throw new Error("Use same-origin HTTPS JSON files without credentials, queries or fragments.");
  }
  return url.href;
}

async function fetchBytes(url, { approve, fetchImpl, signal }) {
  if (typeof approve !== "function" || await approve(url) !== true) {
    throw new DOMException("File request declined.", "AbortError");
  }
  const timeout = AbortSignal.timeout(12000);
  const response = await fetchImpl(url, {
    mode: "cors", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
    cache: "no-store", signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok || !response.body) throw new Error("File unavailable. Try a local JSON upload.");
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      checkSize(total);
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return new Blob(chunks);
}

// Only request an explicitly supplied public manifest and its selected JSON files.
// The caller must show and approve each exact destination separately.
export async function fetchTarget(manifestUrl, {
  name, includeTerms = false, approve, fetchImpl = fetch, signal,
} = {}) {
  const base = new URL(manifestUrl);
  const source = publicJson(base);
  if (!base.pathname.endsWith("/agent-manifest.json")) throw new Error("Expected agent-manifest.json.");
  const options = { approve, fetchImpl, signal };
  const manifest = await readFile(await fetchBytes(source, options), "manifest");
  const entry = selectNetwork(manifest.value, name);
  const networkUrl = publicJson(new URL(entry.hocon, base), base.origin);
  const network = await fetchBytes(networkUrl, options);
  const terms = includeTerms ? await fetchBytes(new URL("agent-terms.json", base).href, options) : null;
  return assemble(manifest, entry, network, terms, source);
}
