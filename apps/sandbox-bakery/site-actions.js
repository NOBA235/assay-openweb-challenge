const loaves = [
  { loaf: "country", title: "Country sourdough", price: "$8" },
  { loaf: "rye", title: "Caraway rye", price: "$7" },
  { loaf: "oat", title: "Honey oat", price: "$6" },
];

export const publicRead = {
  name: "get_menu", effect: "read", description: "Read the public menu, USD prices and pickup hours.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  execute: () => ({
    ok: true, publisher: "Fieldstone Bakery", source: new URL("./", import.meta.url).href,
    pickup: "08:00 to 12:00", currency: "USD", loaves: structuredClone(loaves),
  }),
};

let version = 0;
let reservation = null;
export const changes = new EventTarget();
export const readMenu = () => ({ ...publicRead.execute(), version, reservation });

export function reserve({ loaf, expectedVersion } = {}) {
  if (expectedVersion !== version) return { ok: false, reason: "The selection changed. Read the menu again." };
  const choice = loaves.find(item => item.loaf === loaf);
  if (!choice || reservation) return { ok: false, reason: "Choose an available loaf. Only one reservation per page." };
  reservation = choice.title;
  version++;
  changes.dispatchEvent(new Event("change"));
  return { ok: true, demo: true, reservation, version };
}

export function registerActions(actions) {
  actions.register({ ...publicRead, execute: readMenu });
  actions.register({
    name: "reserve_loaf", effect: "irreversible",
    description: "Reserve one demo loaf in this tab after confirmation. Read website_get_menu for the current version first. No payment.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["loaf", "expectedVersion"],
      properties: {
        loaf: { type: "string", enum: loaves.map(item => item.loaf) },
        expectedVersion: { type: "integer", minimum: 0 },
      },
    },
    execute: reserve,
  });
}
