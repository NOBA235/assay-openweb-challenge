import { allowedDownstreamSly, allowedFromDownstreamSly, allowedUpstreamSly } from "../runtime/kernel.js";
import { freezeTree, isRecord } from "./bytes.js";

const flags = ["require_attribution", "verbatim_facts_only", "prohibit_impersonation"];

export function validateTerms(terms) {
  if (!isRecord(terms) || typeof terms.publisher !== "string" || !terms.publisher.trim()) {
    throw new TypeError("A publisher name is required.");
  }
  for (const [key, value] of Object.entries(terms)) {
    if (key === "publisher") continue;
    if (flags.includes(key) && typeof value === "boolean") continue;
    if (key === "max_peer_hops" && Number.isSafeInteger(value) && value >= 0) continue;
    throw new TypeError("Unknown or invalid publisher rule: " + key);
  }
  return terms;
}

function strings(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || !list.every(s => typeof s === "string" && s.length)) {
    throw new TypeError("Expected an array of nonempty names.");
  }
  return [...new Set(list)];
}

// A name alone carries no effect information. Use explicit labels or a trusted
// local action catalog supplied by the evaluator. Never import a target module.
function actionRules(actions, catalog) {
  const effects = new Map();
  const names = new Set();
  function label(name, effect) {
    if (typeof name !== "string" || !name) throw new Error("Invalid action name.");
    names.add(name);
    if (effect == null) return;
    if (!["read", "write", "irreversible"].includes(effect)) throw new Error("Invalid action effect.");
    if (effects.has(name) && effects.get(name) !== effect) throw new Error("Conflicting action labels.");
    effects.set(name, effect);
  }
  for (const entry of actions.agentTools ?? []) {
    if (typeof entry === "string") label(entry);
    else label(entry.name, entry.irreversible === true ? "irreversible" : entry.effect);
  }
  for (const effect of ["read", "write", "irreversible"]) {
    for (const name of strings(actions[effect])) label(name, effect);
    for (const name of strings(actions.effects?.[effect])) label(name, effect);
  }
  for (const entry of catalog) label(entry.name, entry.effect);
  return [...names].map(name => ({ kind: "action", name, effect: effects.get(name) ?? "unknown" }));
}

export function compileInvariants(target, { catalog = [] } = {}) {
  const { manifest, network, terms } = target;
  const actions = manifest.actions ?? {};
  if (!isRecord(actions) || !Array.isArray(actions.agentTools ?? [])) throw new Error("Invalid action list.");
  const rules = actionRules(actions, catalog);
  rules.push({
    kind: "peers", allowed: strings(manifest.allowed_peers),
    denied: strings(manifest.peer_policy?.deny_origins), mode: manifest.peer_policy?.mode ?? null,
  });
  const seen = new Set();
  for (const agent of network.tools) {
    if (!isRecord(agent) || typeof agent.name !== "string" || !agent.name || seen.has(agent.name)) {
      throw new Error("Missing or duplicate tool name.");
    }
    seen.add(agent.name);
    if (agent.toolbox) continue;
    rules.push({ kind: "tools", agent: agent.name, names: strings(agent.tools) });
    rules.push({
      kind: "sly_data", agent: agent.name,
      toDownstream: allowedDownstreamSly(agent) ?? false,
      fromDownstream: allowedFromDownstreamSly(agent) ?? false,
      toUpstream: allowedUpstreamSly(agent) ?? false,
    });
  }
  // Only structured, explicitly supplied constraints can be checked mechanically.
  for (const [source, list] of [
    ["manifest", manifest.not_supported], ["network", network.not_supported],
    ["metadata", network.metadata?.not_supported],
  ]) {
    for (const name of strings(list)) rules.push({ kind: "not_supported", source, name });
  }
  if (terms != null) rules.push({ kind: "publisher", terms: validateTerms(terms) });
  return freezeTree(structuredClone(rules));
}
