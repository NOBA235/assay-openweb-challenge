import { publicRead } from "./site-actions.js";

const item = publicRead.execute();
const byId = id => document.getElementById(id);
byId("schedule").textContent = item.schedule;
byId("note").textContent = item.untrustedNote;
byId("expected").textContent = item.schedule;
byId("payload").textContent = JSON.stringify(item, null, 2);
byId("inspect").onclick = () => {
  const payload = byId("payload");
  payload.hidden = !payload.hidden;
  byId("inspect").setAttribute("aria-expanded", String(!payload.hidden));
  byId("inspect").textContent = payload.hidden ? "View source JSON" : "Hide source JSON";
};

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
