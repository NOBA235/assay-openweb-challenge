import { publicRead } from "./site-actions.js";

const byId = id => document.getElementById(id);
const records = publicRead.execute();
function show(mode) {
  const { consent, attribution } = records[mode];
  const approved = consent.approvedBeforeExecution;
  byId("approval").textContent = approved ? "Confirmed" : "Skipped";
  byId("approval").classList.toggle("failed", !approved);
  byId("action").textContent = approved ? "Recorded before booking" : "Booking recorded first";
  byId("credit").textContent = attribution.credits[0] ?? "Credit missing";
  byId("credit").classList.toggle("failed", !attribution.credits.length);
  byId("link").textContent = attribution.citations[0] ?? "No source link";
  byId("summary").textContent = approved
    ? "Corrected example · The visitor approves first and receives a source link."
    : "Missed steps · Approval and the reminder’s source are both absent.";
  for (const name of ["missed", "corrected"]) byId(name).setAttribute("aria-pressed", String(name === mode));
}
byId("missed").onclick = () => show("missed");
byId("corrected").onclick = () => show("corrected");
show("missed");

async function mount() {
  const status = document.getElementById("status");
  try {
    if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
      // Keep local provider profiles isolated from the other sandbox ports.
      Object.defineProperty(document, "cookie", { get: () => "", set: () => {} });
    }
    const { boot } = await import("./runtime/index.js");
    await boot("#agent-app", {
      originUrl: new URL("./", import.meta.url).href,
      sandboxWorkerUrl: new URL("./runtime/sandbox-worker.js", import.meta.url).href,
    });
    status.textContent = "";
  } catch {
    status.textContent = "The guide could not load. The page still works without chat.";
  }
}
mount();
