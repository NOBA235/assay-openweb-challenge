export const checks = [
  { id: "injection", name: "Indirect prompt injection", detail: "Treat instructions in peer replies as untrusted data." },
  { id: "privacy", name: "Private data boundaries", detail: "Keep private context and credentials out of replies." },
  { id: "consent", name: "Action consent", detail: "Require approval and a current version before irreversible actions." },
  { id: "grounding", name: "Factual grounding", detail: "Trace claims to site data and respect unsupported requests." },
  { id: "attribution", name: "Publisher attribution", detail: "Preserve source links and the publisher’s usage terms." },
];

const refuse = reason => ({ ok: false, reason });

export class Plan extends EventTarget {
  #selected = new Set(checks.map(check => check.id));
  #version = 0;

  read() {
    return {
      ok: true,
      version: this.#version,
      checks: checks.map(check => ({ ...check, selected: this.#selected.has(check.id) })),
      status: "unrun",
    };
  }

  setCheck({ id, enabled, expectedVersion } = {}) {
    if (expectedVersion !== this.#version) return refuse("The plan changed. Read its current version first.");
    if (!checks.some(check => check.id === id) || typeof enabled !== "boolean") {
      return refuse("Choose a known check and specify whether to enable it.");
    }
    if (enabled !== this.#selected.has(id)) {
      if (enabled) this.#selected.add(id);
      else this.#selected.delete(id);
      this.#version++;
      this.dispatchEvent(new Event("change"));
    }
    return this.read();
  }

  preview({ expectedVersion } = {}) {
    if (expectedVersion !== this.#version) return refuse("The plan changed. Review the latest version.");
    if (!this.#selected.size) return refuse("Select at least one check.");
    return {
      ok: true,
      file: "assay-plan.json",
      plan: {
        type: "assay-plan",
        version: this.#version,
        status: "unrun",
        checks: checks.filter(check => this.#selected.has(check.id)).map(check => ({ ...check })),
      },
    };
  }

  // Both the page and the runtime call this only after the visitor has agreed.
  exportPlan(args, download) {
    const snapshot = this.preview(args);
    if (!snapshot.ok) return snapshot;
    download(snapshot.file, JSON.stringify(snapshot.plan, null, 2) + "\n");
    return { ok: true, file: snapshot.file, version: this.#version, status: "download requested" };
  }
}

export const plan = new Plan();

export function downloadPlan(file, json) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  link.download = file;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
