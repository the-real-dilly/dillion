// Shared by the sub counter and the order service. All prices are integer cents.
export const groups = {
  size: ["Size", { half: "6 inch", whole: "12 inch" }],
  bread: ["Roll", { sesame: "Sesame", white: "White", wheat: "Wheat" }],
  meats: ["Deli meats", { turkey: "Turkey", ham: "Ham", salami: "Salami" }],
  cheese: ["Cheese", { cheddar: "Cheddar", provolone: "Provolone", none: "No cheese" }],
  toppings: [
    "Vegetables",
    { lettuce: "Lettuce", tomato: "Tomato", onion: "Red onion", pickles: "Dill pickles" },
  ],
  sauce: ["Sauce", { mayo: "Mayo", mustard: "Mustard", dry: "No sauce" }],
};
export const states = {
  new: "Received",
  accepted: "Accepted",
  making: "Preparing",
  ready: "Ready for pickup",
  picked: "Picked up",
  cancelled: "Cancelled",
};
export const next = { new: "accepted", accepted: "making", making: "ready", ready: "picked" };
export const defaults = {
  open: false,
  address: "",
  day: "",
  from: "11:00",
  to: "15:00",
  capacity: 4,
  half: 850,
  whole: 1350,
  extra: 150,
};
export const money = (cents) => "$" + (cents / 100).toFixed(2);
export const cost = (s, menu) => (menu[s.size] + Math.max(0, s.meats.length - 1) * menu.extra) * s.qty;
export function ingredients(item) {
  return Object.entries(groups)
    .flatMap(([key, [, choices]]) => [item[key]].flat().map((v) => choices[v]))
    .join(" · ");
}
export function normalize(item) {
  const result = { qty: item?.qty };
  if (!Number.isInteger(result.qty) || result.qty < 1 || result.qty > 8)
    throw Error("Select a quantity from 1 to 8.");
  for (const [key, [, choices]] of Object.entries(groups)) {
    const many = key === "meats" || key === "toppings";
    const picks = many ? item[key] : [item[key]];
    if (
      !Array.isArray(picks) ||
      picks.length !== new Set(picks).size ||
      !picks.every((x) => typeof x === "string" && Object.hasOwn(choices, x))
    )
      throw Error("Check your ingredient choices.");
    result[key] = many ? picks : picks[0];
  }
  if (!result.meats.length && !result.toppings.length && result.cheese === "none")
    throw Error("Add at least one filling.");
  return result;
}
const ny = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export function slots(settings, now = Date.now()) {
  if (!settings.open) return [];
  const first = ny.format(now + 30 * 60000);
  const options = [];
  const start = Date.parse(settings.day + "T" + settings.from + ":00Z");
  const end = Date.parse(settings.day + "T" + settings.to + ":00Z");
  for (let i = start; i <= end && i < start + 86400000; i += 15 * 60000) {
    const local = new Date(i).toISOString().slice(0, 16).replace("T", " ");
    if (local >= first) options.push(local);
  }
  return options;
}
export function slotLabel(slot) {
  return (
    new Date(slot.replace(" ", "T") + ":00Z").toLocaleString("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }) + " ET"
  );
}
