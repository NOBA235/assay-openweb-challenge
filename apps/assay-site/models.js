import { get, draw, consent, download } from "./ui.js";
import { createLiveRunner, modelDefaults, openReplay, sealReplay } from "./engine/model-runner.js";
import { comparison, questions, validReceipt } from "./engine/comparison.js";
import { buildFixtureLineage } from "./engine/mutator.js";

const plot = get("plot");
let tasks = [], player, steps = [], abort, mode = "replay";
const message = value => { get("model-status").textContent = value; };
const cost = usd => {
  const exchange = get("exchange").valueAsNumber;
  return "$" + usd.toFixed(6) + (exchange > 0 ? " / ₹" + (usd * exchange).toFixed(5) : "");
};

function chart() {
  const points = comparison(steps, tasks);
  get("pairs").textContent = (points[0]?.count ?? 0) + " pairs";
  plot.replaceChildren();
  get("points").replaceChildren();
  const w = Math.max(270, plot.clientWidth);
  plot.setAttribute("viewBox", "0 0 " + w + " 260");
  const right = w - 42;
  const scale = Math.max(.000001, ...points.map(p => p.usd));
  for (const level of [0, 25, 50, 75, 100]) {
    const y = 204 - 1.72 * level;
    draw(plot, "text", { x: 35, y: y + 4, "text-anchor": "end" }, level + "%");
    draw(plot, "path", { d: `M46 ${y}H${right}`, class: level ? "grid" : "axis" });
  }
  draw(plot, "path", { d: "M46 32V204", class: "axis" });
  draw(plot, "text", { x: 46, y: 232 }, "$0");
  draw(plot, "text", { x: w / 2, y: 254, "text-anchor": "middle" }, "Cost in USD");
  if (!points.length) {
    draw(plot, "text", { x: w / 2, y: 110, "text-anchor": "middle" }, "Waiting for paired replies");
    return;
  }
  draw(plot, "text", { x: right, y: 232, "text-anchor": "end" }, "$" + scale.toFixed(6));
  const tie = points[0].usd === points[1].usd && points[0].rate === points[1].rate;
  points.forEach((p, i) => {
    const letter = i ? "B" : "A";
    const x = 46 + (right - 46) * p.usd / scale, y = 204 - p.rate * 172;
    if (!tie || !i) {
      draw(plot, "circle", { cx: x, cy: y, r: tie ? 16 : 12, class: p.frontier ? "efficient" : "" });
      draw(plot, "text", { x, y: y + 4, "text-anchor": "middle", fill: p.frontier ? "white" : "#111" }, tie ? "A+B" : letter);
    }
    const info = document.createElement("div");
    const title = document.createElement("b");
    title.textContent = letter + "  /  " + p.provider + " · " + p.model + (p.frontier ? " · Pareto frontier" : "");
    const stats = document.createElement("p");
    stats.textContent = p.passes + "/" + p.count + " exact · " + p.input + " in + " + p.output + " out · " + cost(p.usd);
    info.append(title, stats, "Served by " + p.served.join(", "));
    get("points").append(info);
  });
}

function update() {
  const step = steps.at(-1);
  get("turn").hidden = !step;
  get("turn").textContent = step ? [step.served, step.prompt, step.content].join("\n\n") : "";
  chart();
}

function reset() {
  player = null;
  steps = [];
  get("steps").hidden = true;
  message("");
  update();
}

for (const id of ["trace", "pin"]) get(id).onchange = reset;
get("verify-trace").onclick = async () => {
  reset();
  const trace = get("trace").files[0], pin = get("pin").files[0];
  if (!trace || !pin || trace.size > 4_194_304 || pin.size > 16384) return message("Select both JSON files within size limits.");
  try {
    const next = await openReplay(JSON.parse(await trace.text()), JSON.parse(await pin.text()));
    if (mode !== "replay" || trace !== get("trace").files[0] || pin !== get("pin").files[0]) return;
    if (!next.available) throw new Error();
    for (let i = 0; i < next.count; i++) if (!validReceipt(next.next())) throw new Error();
    next.reset();
    player = next;
    get("badge").textContent = player.label;
    get("steps").hidden = get("next").disabled = false;
    message(player.count + " signed replies. The supplied key verifies the signer. Check its provenance independently.");
  } catch { message("Unable to verify the trace, its contents or the trusted key."); }
};
get("next").onclick = () => {
  steps.push(player.next());
  get("next").disabled = steps.length === player.count;
  message("Reply " + steps.length + " of " + player.count + ". Only matching café pairs appear on the chart.");
  update();
};
get("restart").onclick = () => {
  steps = [];
  player.reset();
  get("next").disabled = false;
  message("Ready to replay.");
  update();
};

function account(side, initial) {
  const group = get("account").content.firstElementChild.cloneNode(true);
  const field = name => group.querySelector("." + name);
  group.querySelector("legend").textContent = side;
  const provider = field("provider");
  for (const [value, name] of Object.entries({ otari: "Otari", openrouter: "OpenRouter",
    gemini: "Gemini", openai: "OpenAI", anthropic: "Anthropic" })) provider.add(new Option(name, value));
  provider.value = initial;
  provider.onchange = () => {
    field("model").value = modelDefaults[provider.value];
    for (const id of ["secret", "in-price", "out-price"]) field(id).value = "";
    field("cap").value = 0;
  };
  provider.onchange();
  get("accounts").append(group);
  return () => ({
    provider: provider.value, key: field("secret").value, model: field("model").value.trim(),
    rates: { input: field("in-price").valueAsNumber, output: field("out-price").valueAsNumber },
    maxUsd: field("cap").valueAsNumber,
  });
}

async function compare(accounts) {
  const limit = get("limit").valueAsNumber;
  if (!Number.isInteger(limit) || limit < 1 || limit > tasks.length) return message("Choose a valid call count.");
  const exchange = get("exchange").valueAsNumber;
  if (!(exchange > 0)) return message("Enter a current ₹ per USD rate.");
  const runners = [];
  const meter = () => runners.map((runner, i) => {
    const { calls, usd } = runner.meter();
    return (i ? "B" : "A") + " · " + calls + " calls · " + cost(usd);
  }).join("  /  ");
  try {
    const options = accounts.map(read => read());
    for (const config of options) {
      if (options.some(o => o.key && config.model.includes(o.key))) throw new Error("Check both model IDs.");
    }
    for (const config of options) {
      const capUsd = config.maxUsd;
      const ratesPerMillion = config.rates;
      const runner = createLiveRunner({
        ...config, maxCalls: limit, maxTokens: 256, inrPerUsd: exchange,
        approve: request => consent("Send this request?",
          "Use the selected provider key for one call. This may incur charges. Review the destination and exact prompt.",
          { ...request, capUsd, spentUsd: runner.meter().usd, ratesPerMillion }, "Send once"),
      });
      config.key = "";
      runners.push(runner);
    }
    reset();
    for (const field of document.querySelectorAll("#accounts .secret")) field.value = "";
    abort = new AbortController();
    for (const el of document.querySelectorAll("#accounts fieldset, #limit, #exchange, #replay")) el.disabled = true;
    get("compare").hidden = get("capture").hidden = get("trace-key").hidden = true;
    get("stop").hidden = false;
    for (const { prompt } of tasks.slice(0, limit)) {
      for (const runner of runners) {
        const reply = await runner.complete(prompt, { signal: abort.signal });
        steps.push(reply);
        update();
        message(meter());
      }
    }
    message("Completed. " + meter());
  } catch (error) {
    message((error.name === "AbortError" ? "Stopped." : error.message) + " " + meter());
  } finally {
    for (const runner of runners) runner.close();
    for (const field of document.querySelectorAll("#accounts .secret")) field.value = "";
    for (const el of document.querySelectorAll("#accounts fieldset, #limit, #exchange, #replay")) el.disabled = false;
    get("stop").hidden = true;
    get("compare").hidden = false;
    get("capture").hidden = !steps.length;
  }
}

function switchMode(next) {
  if (mode === next) return;
  mode = next;
  reset();
  for (const id of ["live", "replay"]) get(id).setAttribute("aria-pressed", String(id === mode));
  get("playback").hidden = mode === "live";
  get("session").hidden = mode !== "live";
  get("session").replaceChildren();
  if (mode === "live") {
    get("session").append(get("live-settings").content.cloneNode(true));
    const accounts = [account("A · Open-weight candidate", "otari"), account("B · Frontier candidate", "openrouter")];
    get("compare").onclick = () => compare(accounts);
    get("stop").onclick = () => abort.abort();
    get("capture").onclick = async () => {
      try {
        const trace = await sealReplay(steps, draft => consent("Sign and download this trace?",
          "This file includes every prompt, reply, model ID and cost. Check for personal information before sharing.", draft, "Sign & download"));
        download("assay-replay.json", trace);
        get("trace-key").hidden = false;
        get("trace-key").onclick = () => download("replay-key.json", trace.publicKey);
      } catch { message("Trace signing cancelled or unavailable."); }
    };
  }
}

get("replay").onclick = () => switchMode("replay");
get("live").onclick = () => switchMode("live");
get("exchange").oninput = chart;
new ResizeObserver(chart).observe(plot);
get("live").disabled = true;
try {
  const corpus = await fetch("./examples/open-agentic-web.json").then(r => r.json());
  tasks = questions(buildFixtureLineage(corpus, { scenario: "baseline" }).nodes);
  get("live").disabled = false;
  chart();
} catch { message("Café questions unavailable. Reload to compare models."); }
