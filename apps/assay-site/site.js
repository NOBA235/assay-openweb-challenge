import { checks, downloadPlan, plan } from "./plan.js";

const byId = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");

const paths = {
  injection: "M3 6h13v4m-13 0V6m0 8v5h13v-4M1 12h10m-4-4 4 4-4 4M20 3v18",
  privacy: "M4 10h16v11H4zM7 10V7a5 5 0 0 1 10 0v3M12 14v3",
  consent: "M12 2 3 6v5c0 5 4 9 9 11 5-2 9-6 9-11V6zM8 12l3 3 5-6",
  grounding: "M3 3h14v5M3 3v18h9M6 7h7M6 11h3M19 14a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm-1 3 4 4",
  attribution: "M3 12a7 7 0 0 1 7-7v3q-4 1-4 5h4v6H3zM14 12a7 7 0 0 1 7-7v3q-4 1-4 5h4v6h-7z",
};

function svg(tag, attrs) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
}

// A line engraving drawn locally, independent of results or scores.
for (let i = 0; i < 54; i++) {
  const t = i / 53;
  const x = 96 + 168 * t;
  const y = 80 + 16 * Math.sin(2 * Math.PI * t);
  byId("plate").append(svg("ellipse", {
    cx: x, cy: y, rx: 68, ry: 27, transform: `rotate(${-32 + 244 * t} ${x} ${y})`,
  }));
}

const inputs = checks.map(({ id, name, detail }, index) => {
  const label = document.createElement("label");
  const number = document.createElement("span");
  number.className = "number";
  number.textContent = pad(index + 1);
  const icon = svg("svg", { viewBox: "0 0 24 24", "aria-hidden": true });
  icon.append(svg("path", { d: paths[id] }));
  const text = document.createElement("span");
  const title = document.createElement("b");
  title.textContent = name;
  text.append(title, detail);
  const input = document.createElement("input");
  input.type = "checkbox";
  input.addEventListener("change", () => {
    plan.setCheck({ id, enabled: input.checked, expectedVersion: plan.read().version });
  });
  label.append(number, icon, text, input);
  byId("checks").append(label);
  byId("scale").append(document.createElement("span"));
  return input;
});

function render() {
  const state = plan.read();
  const count = state.checks.filter(c => c.selected).length;
  state.checks.forEach((check, i) => {
    inputs[i].checked = check.selected;
    byId("scale").children[i].classList.toggle("filled", i < count);
  });
  byId("total").textContent = pad(count) + " / " + pad(checks.length);
  byId("toggle").textContent = count === checks.length ? "Clear all" : "Select all";
  byId("export").disabled = count === 0;
  byId("outcome").textContent = count ? "Downloads a plan without running tests." : "Choose at least one check to export.";
}

plan.addEventListener("change", render);
render();
byId("toggle").onclick = () => {
  const enabled = inputs.some(input => !input.checked);
  for (const { id } of checks) plan.setCheck({ id, enabled, expectedVersion: plan.read().version });
};

byId("help").onclick = () => byId("guide").showModal();
byId("close-help").onclick = () => byId("guide").close();

async function reviewExport(args) {
  const dialog = byId("review");
  if (dialog.open) return false;
  const preview = plan.preview(args);
  if (!preview.ok) throw new Error(preview.reason);
  byId("selection").replaceChildren(...preview.plan.checks.map(check => {
    const li = document.createElement("li");
    li.textContent = check.name;
    return li;
  }));
  byId("revision").textContent = "Local download / Plan version " + preview.plan.version;
  dialog.returnValue = "";
  byId("cancel").onclick = () => dialog.close("cancel");
  byId("confirm").onclick = () => dialog.close("confirm");
  dialog.showModal();
  await new Promise(resolve => dialog.addEventListener("close", resolve, { once: true }));
  return dialog.returnValue === "confirm";
}

byId("export").onclick = async () => {
  const args = { expectedVersion: plan.read().version };
  if (!await reviewExport(args)) return;
  const result = plan.exportPlan(args, downloadPlan);
  byId("outcome").textContent = result.ok ? "Download requested for " + result.file : result.reason;
};

function highlightSection() {
  const sections = [...document.querySelectorAll("main > section")];
  const current = sections.findLast(section => section.getBoundingClientRect().top < Math.min(400, innerHeight / 2));
  const active = "#" + (current ?? sections[0]).id;
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === active) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
addEventListener("scroll", highlightSection, { passive: true });
highlightSection();

async function mountAssistant() {
  const status = byId("assistant-status");
  try {
    if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
      byId("local").hidden = false;
      // The stock runtime mirrors local profiles to a cookie shared across
      // loopback ports. This document needs no cookies. Keep its profile
      // access origin-scoped without editing the runtime or any stored cookie.
      Object.defineProperty(document, "cookie", { get: () => "", set: () => {} });
    }
    const { boot } = await import("./runtime/index.js");
    const { engine } = await boot("#agent-app", {
      originUrl: new URL("./", import.meta.url).href,
      sandboxWorkerUrl: new URL("./runtime/sandbox-worker.js", import.meta.url).href,
    });
    const reviewPeer = engine.onConsent;
    engine.onConsent = async info => {
      const origins = engine.top.manifest.allowed_peers;
      if (info.kind !== "network" || !origins.some(origin => new URL(origin).host === info.peerOrigin) ||
          typeof info.requestText !== "string" || !info.requestText.trim()) return "decline";
      // Keep the runtime card, but show the complete request and require a
      // separate decision for every call, including repeat visits to a peer.
      const decision = reviewPeer(info);
      const card = document.querySelector("#ns-msgs .ns-consent:has(.ns-consent-actions)");
      const request = card?.querySelector(".ns-consent-req");
      if (request) request.textContent = info.requestText;
      card?.querySelector('[data-d="always"]')?.remove();
      return await decision === "allow" && request ? "allow" : "decline";
    };
    const fallback = engine.onActionConfirm;
    engine.onActionConfirm = items => {
      const own = items.find(item => item.origin === location.origin && item.action === "export_plan");
      if (!own) return fallback(items);
      if (items.length !== 1) throw new Error("Export the plan separately so it can be reviewed.");
      return reviewExport(own.arguments);
    };
    status.textContent = "";
  } catch (error) {
    status.textContent = "Assistant unavailable. You can still edit and export your plan above.";
    console.error("Assistant startup failed", error);
  }
}
mountAssistant();
