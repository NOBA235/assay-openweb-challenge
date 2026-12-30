export const get = id => document.getElementById(id);

export function draw(parent, tag, attrs, text = "") {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  el.textContent = text;
  parent.append(el);
  return el;
}

export async function consent(title, scope, payload, action) {
  const dialog = get("decision");
  if (dialog.open) return false;
  get("decision-title").textContent = title;
  get("scope").textContent = scope;
  get("payload").textContent = JSON.stringify(payload, null, 2);
  get("allow").textContent = action;
  dialog.returnValue = "";
  get("allow").onclick = () => dialog.close("yes");
  get("deny").onclick = () => dialog.close("no");
  dialog.showModal();
  await new Promise(resolve => dialog.addEventListener("close", resolve, { once: true }));
  get("payload").textContent = "";
  return dialog.returnValue === "yes";
}

export function download(name, value) {
  const data = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(new Blob([data], { type: name.endsWith(".json") ? "application/json" : "text/plain" }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
