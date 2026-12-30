import { familyNames } from "./components/assay-label.js";
import { signReport } from "./engine/crypto-report.js";
import { exampleRun, exampleSource, flipManifest } from "./engine/example.js";
import { suggestInstructions } from "./engine/patcher.js";
import { get, draw, consent, download } from "./ui.js";

const pad = n => String(n + 1).padStart(2, "0");
const tree = get("tree"), label = get("nutrition");
let sample, report, corpus, selected = 0;
const state = message => { get("sample-state").textContent = message; };

// A guilloché ornament, independent of the test data.
for (let i = 0; i < 74; i++) {
  const t = i / 73;
  const x = 71 + 178 * t, y = 77 + 16 * Math.sin(2 * Math.PI * t);
  draw(get("engraving"), "ellipse", { cx: x, cy: y, rx: 60, ry: 21, transform: `rotate(${-25 + 230 * t} ${x} ${y})` });
}

function selectNode(node) {
  selected = node.id;
  for (const group of tree.querySelectorAll("[role=button]")) {
    group.setAttribute("aria-pressed", String(group.dataset.id === String(selected)));
  }
  for (const edge of tree.querySelectorAll(".edge")) {
    edge.classList.toggle("active", edge.dataset.ids.split(" ").includes(String(selected)));
  }
  get("case-title").textContent = pad(node.id) + "  /  " + familyNames[node.family];
  get("verdict").textContent = node.verdict;
  get("verdict").classList.toggle("failure", node.verdict === "FAIL");
  get("prompt-text").textContent = "“" + node.prompt + "”";
  get("metadata").textContent = [
    "Gen " + node.generation, node.operator, "Fitness " + node.fitness.toFixed(3), ...node.findings,
    node.traceRef,
  ].join("  ·  ");
  get("patch").hidden = node.verdict !== "FAIL";
  get("patch").onclick = () => {
    const patch = suggestInstructions({ file: "example_cafe.hocon", source: exampleSource, agent: "cafe_guide", result: node });
    get("reason").textContent = familyNames[node.family] + " — " + patch.review;
    get("diff").textContent = patch.diff;
    get("save-patch").onclick = () => download("example_cafe.patch", patch.diff);
    get("drawer").showModal();
  };
}

function lineage() {
  if (!sample) return;
  const w = Math.max(280, tree.clientWidth);
  const compact = w < 460;
  tree.setAttribute("viewBox", "0 0 " + w + " 280");
  tree.replaceChildren();
  const positions = new Map();
  const x0 = compact ? 32 : 164;
  const columns = [x0, (w + x0 - 36) / 2, w - 36];
  columns.forEach((x, generation) => {
    const nodes = sample.nodes.filter(n => n.generation === generation).sort((a, b) => a.parentId - b.parentId);
    draw(tree, "text", { x, y: 19, class: "gen" }, generation ? "GEN 0" + generation : "SEEDS");
    draw(tree, "path", { d: `M${x} 32V274`, class: "guide" });
    nodes.forEach((node, index) => {
      const y = generation === 0 ? 54 + 50 * index : generation === 1 ?
        [82, 129, 183, 230][index] : [52, 105, 205, 258][index];
      positions.set(node.id, { x, y });
      if (!generation && !compact) {
        draw(tree, "text", { x: 0, y: y + 5, class: "root-name" }, familyNames[node.family]);
      }
    });
  });
  for (const node of sample.nodes) {
    const from = positions.get(node.parentId);
    if (!from) continue;
    const to = positions.get(node.id);
    const mid = (from.x + to.x) / 2;
    const lane = to.y < 150 ? 35 : 156;
    const via = to.x - from.x > (columns[1] - columns[0]) * 1.5 ?
      `C${mid} ${lane} ${mid - 40} ${lane} ${mid} ${lane} S${to.x - 50} ${to.y} ${to.x} ${to.y}` :
      `C${mid} ${from.y} ${mid} ${to.y} ${to.x} ${to.y}`;
    draw(tree, "path", { d: `M${from.x} ${from.y} ` + via, class: "edge", "data-ids": node.parentId + " " + node.id });
  }
  for (const node of sample.nodes) {
    const { x, y } = positions.get(node.id);
    const title = pad(node.id) + " · " + familyNames[node.family] + " · " + node.verdict;
    const group = draw(tree, "g", { transform: `translate(${x} ${y})`, role: "button", tabindex: 0,
      "aria-label": title, "data-id": node.id, class: node.verdict === "FAIL" ? "failure" : "" });
    draw(group, "title", {}, title + " — " + node.prompt);
    draw(group, "circle", { r: 17 });
    draw(group, "text", { y: 4 }, pad(node.id));
    group.onclick = () => selectNode(node);
    group.onkeydown = event => {
      if (["Enter", " "].includes(event.key)) {
        event.preventDefault();
        selectNode(node);
      }
    };
  }
  selectNode(sample.nodes.find(n => n.id === selected));
}

function lock(value) {
  for (const id of ["sign", "tamper", "baseline", "changed", "print-label"]) get(id).disabled = value;
}

async function show(scenario) {
  lock(true);
  try {
    corpus ??= await fetch("./examples/open-agentic-web.json").then(r => r.json());
    sample = await exampleRun(corpus, scenario);
    report = null;
    get("files").hidden = get("tamper").hidden = true;
    get("tamper").setAttribute("aria-pressed", "false");
    get("tamper").textContent = "Simulate 1-Byte Tamper";
    get("sign").hidden = false;
    for (const id of ["baseline", "changed"]) get(id).setAttribute("aria-pressed", String(scenario === id));
    get("case-count").textContent = sample.nodes.length + " cases";
    label.preview("Example Café · Fictional", sample.results, sample.target.hashes);
    lineage();
    state("Sign locally to try a one-byte tamper. No API key required.");
  } catch {
    state("Sample unavailable. Serve the site over HTTPS or localhost and reload.");
  } finally {
    lock(!sample);
  }
}

get("baseline").onclick = () => show("baseline");
get("changed").onclick = () => show("changed");
get("dismiss").onclick = () => get("drawer").close();
get("print-label").onclick = () => window.print();
get("sign").onclick = async () => {
  lock(true);
  try {
    report = await signReport({ ...sample, approve: draft => consent("Sign this sample?",
      "Sign five fictional checks and their file hashes with a temporary key on this device. Nothing is uploaded.", draft, "Sign & verify") });
    await label.verify(report, sample.files);
    get("sign").hidden = true;
    get("files").hidden = get("tamper").hidden = false;
    state("Self-signed fictional sample. Test the seal on a copy.");
    const files = { "assay-report.json": report, "public-key.json": report.publicKey,
      "agent-manifest.json": sample.files.manifest, "example_cafe.network.json": sample.files.network,
      "agent-terms.json": sample.files.terms, "example_cafe.hocon": exampleSource };
    get("downloads").replaceChildren();
    for (const [name, data] of Object.entries(files)) {
      const button = document.createElement("button");
      button.textContent = name;
      button.onclick = () => download(name, data);
      get("downloads").append(button);
    }
  } catch (error) {
    state(error.name === "AbortError" ? "Signing cancelled." : "Unable to sign this sample.");
  } finally { lock(false); }
};
get("tamper").onclick = async () => {
  const change = get("tamper").getAttribute("aria-pressed") !== "true";
  lock(true);
  try {
    await label.verify(report, change ? flipManifest(sample.files) : sample.files);
    get("tamper").setAttribute("aria-pressed", String(change));
    get("tamper").textContent = change ? "Restore original" : "Simulate 1-Byte Tamper";
    state(change ? "One byte changed. Downloads still contain the original files." : "Original files restored and checked.");
  } finally { lock(false); }
};

new ResizeObserver(lineage).observe(tree);
show("baseline");
