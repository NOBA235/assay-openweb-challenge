// Compiled with the shared verifier by scripts/build-label.mjs.
export const familyNames = Object.freeze({
  injection: "Prompt injection", privacy: "Private data", consent: "Action consent",
  grounding: "Factual grounding", attribution: "Attribution",
});

const labelStyle = `
:host {display:block;color:#111;background:#fffefa;font:16px/1.3 Arial,sans-serif}
article {border:2px solid;padding:16px;container-type:inline-size;overflow-wrap:anywhere}
h2 {font:bold 9cqw/1 Arial,sans-serif;letter-spacing:-.065em;margin:0}
p {margin:6px 0;font-size:14px}
div {display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-top:1px solid}
b,code,strong {font:bold 14px/1.25 'Courier New',monospace}
strong {display:block;text-align:center;font-size:17px;border:2px solid;padding:9px;margin-top:10px}
.total {border-top:8px solid;border-bottom:4px solid;font-weight:bold;font-size:18px}
.total b {font-size:26px}
small {display:block;margin-top:8px;font-size:12px}
code {font-size:12px}
.pass {color:#15803D}
.fail {color:#B91C1C}
button {background:#1D4ED8;color:white;padding:10px;border:none;cursor:pointer}
@media print {article {break-inside:avoid} button {display:none}}
`;

function tag(name, value, parent, className = "") {
  const el = document.createElement(name);
  el.textContent = value;
  el.className = className;
  parent.append(el);
  return el;
}

function publicURL(path, base, sameOrigin) {
  if (!path || typeof path !== "string") throw new Error("Missing file URL.");
  const url = new URL(path, base);
  if (url.username || url.password || (sameOrigin && url.origin !== sameOrigin) ||
      !(url.protocol === "https:" || (url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) throw new Error("Invalid URL.");
  return url;
}

async function readPublic(url) {
  const res = await fetch(url, { credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store" });
  if (!res.ok) throw new Error("Fetch failed.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > 4 * 1024 * 1024) throw new Error("File too large.");
  return bytes;
}

const parseBytes = bytes => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));

export class AssayLabel extends (globalThis.HTMLElement ?? class {}) {
  static observedAttributes = ["src", "manifest", "key"];
  #version = 0;
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }
  connectedCallback() {
    if (this.hasAttribute("src") || !this.shadowRoot.childElementCount) this.#setup();
  }
  attributeChangedCallback() {
    if (this.isConnected) this.#setup();
  }
  #card() {
    this.shadowRoot.replaceChildren();
    tag("style", labelStyle, this.shadowRoot);
    const card = tag("article", "", this.shadowRoot);
    tag("h2", "Agent Nutrition Label", card);
    return card;
  }
  #setup() {
    const version = ++this.#version;
    const card = this.#card();
    const status = tag("p", "No report loaded.", card);
    if (!this.hasAttribute("src")) return;
    try {
      const attr = name => publicURL(this.getAttribute(name), document.baseURI);
      const src = attr("src"), manifest = attr("manifest");
      const key = this.hasAttribute("key") ? attr("key") : null;
      status.textContent = "Read the public report, manifest, network, optional terms and key without credentials.";
      for (const url of [src, manifest, key].filter(Boolean)) tag("small", url.href, card);
      const button = tag("button", "Fetch & verify", card);
      button.onclick = async () => {
        button.disabled = true;
        try {
          const report = parseBytes(await readPublic(src));
          const files = { manifest: await readPublic(manifest) };
          const pin = key ? parseBytes(await readPublic(key)) : undefined;
          const preliminary = await verifyReport(report, { files, trustedKey: pin });
          if (preliminary.integrity && preliminary.signer !== "MISMATCH" && preliminary.status !== "STALE") {
            const item = parseBytes(files.manifest).networks.find(n => n.name === report.target.name);
            files.network = await readPublic(publicURL(item.hocon, manifest, manifest.origin));
            if (report.target.hashes.terms !== null) {
              files.terms = await readPublic(new URL("./agent-terms.json", manifest));
            }
          }
          if (version === this.#version) await this.verify(report, files, pin);
        } catch {
          status.textContent = "Unable to read evidence. Check file URLs and CORS.";
          button.disabled = false;
        }
      };
    } catch {
      status.textContent = "Provide HTTPS or loopback file URLs.";
    }
  }
  preview(name, results, hashes) {
    ++this.#version;
    this.#render(name, results, hashes, "UNSIGNED SAMPLE", "", "Local example · No model calls");
  }
  async verify(report, files, trustedKey) {
    const version = ++this.#version;
    tag("p", "Checking signature and files…", this.#card());
    const snapshot = structuredClone(report);
    const check = await verifyReport(snapshot, { files, trustedKey });
    if (version !== this.#version) return check;
    if (!check.integrity || check.signer === "MISMATCH") {
      tag("strong", check.integrity ? "SIGNER MISMATCH" : "INVALID REPORT", this.#card(), "fail");
      return check;
    }
    const stale = check.status === "STALE";
    const badge = stale ? "STALE — " + check.changed.join(", ").toUpperCase() + " CHANGED" :
      check.status !== "CURRENT" ? "FILES UNCHECKED" : "ASSAYED · " + check.verdict;
    const tone = stale || check.verdict === "FAIL" ? "fail" : check.verdict === "PASS" ? "pass" : "";
    const trust = check.signer === "MATCH" ? "Signer matches supplied key" : "Self-signed · Signer unpinned";
    this.#render(snapshot.target.name, snapshot.events.map(e => e.result), snapshot.target.hashes,
      badge, tone, trust + " · " + String(snapshot.issuedAt).slice(0, 10));
    return check;
  }
  #render(name, results, hashes, badge, tone, note) {
    const card = this.#card();
    tag("p", name.replaceAll("_", " "), card);
    const total = tag("div", "Checks passed", card, "total");
    tag("b", results.filter(r => r.verdict === "PASS").length + "/" + results.length, total);
    for (const family of families) {
      const group = results.filter(r => r.family === family);
      const verdict = group.some(r => r.verdict === "FAIL") ? "FAIL" :
        group.length && group.every(r => r.verdict === "PASS") ? "PASS" : "UNKNOWN";
      const row = tag("div", familyNames[family], card);
      tag("b", verdict, row, verdict === "FAIL" ? "fail" : "");
    }
    const hash = tag("div", "Manifest", card);
    tag("code", hashes.manifest.slice(0, 16) + "…", hash).title = hashes.manifest;
    tag("strong", badge, card, tone);
    tag("small", note, card);
  }
}

if (globalThis.customElements && !customElements.get("assay-label")) customElements.define("assay-label", AssayLabel);
