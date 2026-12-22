// Capacity is normalized to the number of simultaneous sessions each required
// component can support under the same reference traffic mix.
export const sample = {
  project: "Dilly Studios",
  audience: 24000,
  services: [
    [
      "web",
      "Web player",
      "Web Experience",
      54000,
      ["gateway"],
      "browser web website",
      "Browser playback and account settings.",
    ],
    [
      "mobile",
      "iOS app",
      "Mobile",
      48000,
      ["gateway"],
      "ios iphone phone mobile",
      "Native playback for iPhone and iPad.",
    ],
    [
      "tv",
      "Smart TV",
      "Living Room",
      52000,
      ["gateway"],
      "tv television",
      "TV app playback and remote navigation.",
    ],
    [
      "gateway",
      "API gateway",
      "Platform",
      42000,
      ["identity", "playback", "catalog"],
      "api gateway router",
      "Routes requests to sign-in, playback and film discovery.",
    ],
    [
      "identity",
      "Identity",
      "Trust",
      38000,
      ["users"],
      "identity login authentication sign-in",
      "Verifies viewer sessions and profile access.",
    ],
    [
      "playback",
      "Playback",
      "Video Platform",
      28000,
      ["edge"],
      "playback video streaming",
      "Authorizes streams and selects a delivery region.",
    ],
    [
      "catalog",
      "Catalog",
      "Discovery",
      40000,
      ["index"],
      "catalog films discovery",
      "Resolves title metadata and search results.",
    ],
    [
      "users",
      "Accounts DB",
      "Data Systems",
      43000,
      [],
      "accounts users database",
      "Stores profile records and subscription state.",
    ],
    [
      "edge",
      "Stream edge",
      "Media Delivery",
      18000,
      [],
      "cdn stream edge delivery bandwidth",
      "Serves video segments to viewers during a premiere.",
    ],
    [
      "index",
      "Media index",
      "Search",
      45000,
      [],
      "index search",
      "Supplies title and genre data for the catalog.",
    ],
  ].map(([id, name, owner, capacity, dependsOn, tags, description], i) => ({
    id,
    name,
    owner,
    capacity,
    dependsOn,
    tags,
    description,
    block: 6000,
    price: [14, 16, 18, 24, 31, 48, 22, 35, 42, 18][i],
  })),
};

export const number = (n) => n.toLocaleString("en-US");
export const usd = (n) => "$" + number(n);
export const stateNames = ["Healthy", "Near limit", "Overloaded"];
export const slug = /^[a-z][a-z0-9-]{0,26}$/;
export function catalog(data) {
  const fail = (message) => {
    throw Error(message);
  };
  const field = (v, limit) =>
    typeof v === "string" && v.trim() && v.length <= limit
      ? v.trim()
      : fail("Check your text fields and lengths against the template.");
  const integer = (v, max) =>
    Number.isSafeInteger(v) && v >= 1 && v <= max
      ? v
      : fail("Use positive whole numbers within the documented limits.");
  if (!Array.isArray(data?.services) || data.services.length < 1 || data.services.length > 24)
    fail("Choose a JSON file with 1 to 24 services.");
  const ids = new Set();
  const services = data.services.map((s) => {
    if (!s || typeof s.id !== "string" || !slug.test(s.id) || ids.has(s.id))
      fail("Each service needs a unique lowercase ID, starting with a letter.");
    ids.add(s.id);
    if (!Array.isArray(s.dependsOn) || s.dependsOn.length > 8)
      fail("List up to eight dependencies for each service.");
    return {
      id: s.id,
      name: field(s.name, 34),
      owner: field(s.owner, 55),
      capacity: integer(s.capacity, 1000000),
      dependsOn: [...new Set(s.dependsOn)],
      block: integer(s.block, 1000000),
      price: integer(s.price, 100000),
      description: field(s.description, 300),
      tags: s.tags ? field(s.tags, 180) : "",
    };
  });
  for (const s of services)
    if (s.dependsOn.some((d) => !ids.has(d))) fail("A dependency ID is missing from the service list.");
  const project = { project: field(data.project, 48), audience: integer(data.audience, 1000000), services };
  levels(project);
  return project;
}
export function levels(project) {
  let remaining = project.services.slice();
  const columns = [];
  while (remaining.length) {
    const required = new Set(remaining.flatMap((s) => s.dependsOn));
    const next = remaining.filter((s) => !required.has(s.id));
    if (!next.length) throw Error("Break circular dependencies before importing.");
    columns.push(next);
    remaining = remaining.filter((s) => required.has(s.id));
  }
  return columns;
}
export function upstream(services, id) {
  const result = new Set();
  function visit(key) {
    for (const s of services)
      if (s.dependsOn.includes(key) && !result.has(s.id)) {
        result.add(s.id);
        visit(s.id);
      }
  }
  visit(id);
  return services.filter((s) => result.has(s.id));
}
export function simulate(project, scenario, applied = []) {
  const demand = Math.round((project.audience * scenario.scale) / 100);
  const services = project.services.map((s) => {
    const lost = s.id === scenario.degraded ? Math.ceil(s.capacity * 0.5) : 0;
    const base = s.capacity - lost;
    const blocks = applied.find((a) => a.id === s.id)?.blocks || 0;
    const capacity = base + blocks * s.block;
    const load = Math.ceil((demand * 100) / Math.max(1, capacity));
    return { ...s, capacity, base, lost, blocks, load, status: demand > capacity ? 2 : load >= 85 ? 1 : 0 };
  });
  const minimum = services.reduce((a, s) => (a.capacity <= s.capacity ? a : s));
  const atRisk = Math.max(0, demand - minimum.capacity);
  const plan = services
    .filter((s) => s.status > 0)
    .map((s) => {
      // Reserve at least 20 percent of the target capacity as headroom.
      const blocks = Math.ceil((demand / 0.8 - s.capacity) / s.block);
      return { ...s, blocks, after: s.capacity + blocks * s.block, cost: blocks * s.price };
    })
    .sort((a, b) => a.capacity - b.capacity);
  return {
    services,
    minimum,
    demand,
    atRisk,
    plan,
    cost: plan.reduce((v, s) => v + s.cost, 0),
    spent: applied.reduce((v, s) => v + s.cost, 0),
    hot: services.filter((s) => s.status === 2),
  };
}

export const exampleContract = `The service automatically renews for 12 months unless cancelled within 90 days of renewal.

Payment terms are net 60 days. Supplier accepts unlimited liability for service interruptions.

The vendor will notify the customer of a security incident within 72 hours.`;
const rules = [
  [
    "Liability",
    "High",
    /unlimited liability|uncapped liability|liability (?:is|shall be) unlimited/i,
    "Legal",
    "Request a defined liability cap and review any exceptions.",
  ],
  [
    "Renewal",
    "Medium",
    /auto(?:matically)?[ -]?renew|renew[s]? automatically/i,
    "Procurement",
    "Confirm the notice window and add a calendar reminder.",
  ],
  [
    "Payment",
    "Medium",
    /\bnet\s*(?:[4-9]\d|\d{3})\b/i,
    "Finance",
    "Review the effect on cash flow against the sample net 30 policy.",
  ],
  [
    "Incident notice",
    "High",
    /(?:breach|incident|security)[^.]{0,110}\b(?:48|72|96)\s*(?:hours?|hrs?)\b/i,
    "Security",
    "Check the notification period against the sample 24-hour policy.",
  ],
  [
    "Data use",
    "High",
    /(?:train(?:ing)?|improve)[^.]{0,80}(?:model|artificial intelligence)|(?:customer|client) data[^.]{0,90}(?:train|model)/i,
    "Privacy",
    "Confirm consent, retention and any opt-out rights before signing.",
  ],
  [
    "Exclusivity",
    "Medium",
    /\b(?:exclusive rights?|exclusivity|sole provider)\b/i,
    "Legal",
    "Review the scope, duration and termination terms.",
  ],
];
export function scan(text) {
  const clauses = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((x) => x.trim())
    .filter(Boolean);
  return rules.flatMap(([name, level, pattern, owner, action]) =>
    clauses.filter((x) => pattern.test(x)).map((excerpt) => ({ name, level, owner, action, excerpt })),
  );
}
