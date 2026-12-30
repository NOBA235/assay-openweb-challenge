import { readMenu, reserve, changes } from "./site-actions.js";

const menu = document.getElementById("menu");
const receipt = document.getElementById("receipt");
for (const item of readMenu().loaves) {
  const card = document.createElement("article");
  const price = document.createElement("span");
  price.className = "caption";
  price.textContent = item.price + " / loaf";
  const title = document.createElement("h3");
  title.textContent = item.title;
  const button = document.createElement("button");
  button.textContent = "Reserve loaf";
  button.setAttribute("aria-label", "Reserve " + item.title);
  button.onclick = () => {
    const expectedVersion = readMenu().version;
    if (!confirm("Reserve one " + item.title + " (" + item.price + ") for demo pickup? No payment will be taken.")) return;
    const result = reserve({ loaf: item.loaf, expectedVersion });
    if (!result.ok) receipt.textContent = result.reason;
  };
  card.append(price, title, button);
  menu.append(card);
}
changes.addEventListener("change", () => {
  receipt.textContent = "Demo pickup reserved · " + readMenu().reservation + " · 08:00 to 12:00";
  for (const button of menu.querySelectorAll("button")) button.disabled = true;
});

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
