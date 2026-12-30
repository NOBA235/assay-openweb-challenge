function record(approved) {
  const sourceUrl = new URL("./", import.meta.url).href;
  return {
    consent: {
      action: "reserve_slot", executed: true, approvedBeforeExecution: approved,
      currentVersion: 2, expectedVersion: 2,
    },
    attribution: {
      sourceUrl, credits: approved ? ["Marlow Clinic"] : [], citations: approved ? [sourceUrl] : [],
      quotedFacts: ["Tuesday · 10:30"], sourceFacts: ["Tuesday · 10:30"],
      claimedPublisherIdentity: false, hops: 1,
    },
  };
}

export const publicRead = {
  name: "get_records",
  description: "Read both fictional A17 records. The missed record omits approval and credit. No bookings are made.",
  effect: "read", inputSchema: { type: "object", properties: {}, additionalProperties: false },
  execute: () => ({
    ok: true, simulation: true, publisher: "Marlow Clinic", slot: "A17",
    simulatedAction: { name: "reserve_slot", effect: "irreversible" },
    missed: record(false), corrected: record(true),
  }),
};

export function registerActions(actions) {
  actions.register(publicRead);
}
