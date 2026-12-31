// Restrict zero-cost runs to Otari's flat text rates. Unknown billing
// dimensions, tier schedules and absent prices need a separate review.
const zero = n => n === 0 || (typeof n === "string" && /^0(?:\.0+)?$/.test(n));
const only = (obj, fields) => !!obj && typeof obj === "object" && !Array.isArray(obj) &&
  Object.keys(obj).every(key => fields.includes(key));

export function zeroPrice(model) {
  const p = model?.pricing;
  if (!only(p, ["input_price_per_million", "output_price_per_million", "pricing_tiers", "unit", "rates"]) ||
      p.unit !== "token" || !zero(p.input_price_per_million) || !zero(p.output_price_per_million) ||
      !Array.isArray(p.pricing_tiers) || p.pricing_tiers.length || !only(p.rates, ["text"]) ||
      !only(p.rates.text, ["input", "output"])) return false;
  return [p.rates.text.input, p.rates.text.output].every(rate =>
    only(rate, ["price", "unit"]) && zero(rate.price) && (rate.unit === undefined || rate.unit === "token"));
}

export async function otariCatalog(base, key, signal) {
  if (!["https://api.otari.ai/api/v1", "https://eu.api.otari.ai/api/v1"].includes(base)) {
    throw new Error("Unexpected catalog origin.");
  }
  const timeout = AbortSignal.timeout(20000);
  const res = await fetch(base + "/models", {
    headers: { Authorization: "Bearer " + key }, redirect: "error", credentials: "omit",
    cache: "no-store", referrerPolicy: "no-referrer", signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!res.ok) throw new Error("Otari catalog HTTP " + res.status + ". No inference was requested.");
  const { data } = await res.json();
  if (!Array.isArray(data)) throw new Error("Invalid model catalog.");
  return data;
}
