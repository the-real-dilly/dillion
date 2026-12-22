const paths = {
  atlas: "M12 3 3 8l9 5 9-5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5",
  twin: "M12 2 3 7v10l9 5 9-5V7l-9-5ZM3 7l9 5 9-5m-9 5v10",
  mission: "M3 13h4l3-9 4 16 3-10 2 3h3M3 5h2m-2 14h2",
  incident: "M10 5Q12 2 14 5l8 14q0 2-2 2H4q-2 0-2-2ZM12 10v4m0 3v.3",
  handoff: "M3 7h17l-4-4m5 14H4l4 4m12-14-4 4M4 17l4-4",
  deals: "M5 2h10l5 5v15H5ZM14 2v6h6M9 12h7m-7 4h5",
  brief: "M5 4h14v17H5ZM9 2h6v4H9ZM9 11h6m-6 5h6",
  import: "M12 15V3M7 8l5-5 5 5M4 14v6h16v-6",
  save: "M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  send: "M12 20V4m-7 7 7-7 7 7",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  back: "M20 12H4m6-6-6 6 6 6",
  north: "M6 18 18 6M7 6h11v11",
  close: "M5 5 19 19M5 19 19 5",
  menu: "M3 6h18M3 12h18M3 18h18",
  reset: "M4 10a8 8 0 1 1 1 7M4 4v6h6",
  team: "M10 13a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm-8 8q1-6 8-6t8 6M17 5q6 4 0 7m2 4 3 4",
  star: "M11 2Q10 11 2 12q8 1 9 10 1-9 9-10-8-1-9-10Zm8 0v6m-3-3h6",
  graph: "M9 3h6v5H9Zm3 5v4m-8 4v-4h16v4M1 16h6v5H1Zm16 0h6v5h-6Z",
  list: "M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1",
  web: "M2 12a10 10 0 1 1 20 0 10 10 0 1 1-20 0Zm0 0h20M12 2q-9 10 0 20Q21 12 12 2Z",
  mobile: "M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2ZM11 18h2",
  tv: "M2 5h20v14H2ZM8 22h8M9 2l3 3 3-3",
  gateway: "M4 4h16v6H4Zm0 10h16v6H4ZM7 7h1m-1 10h1",
  identity: "M12 2 3 5v6q0 7 9 11 9-4 9-11V5L12 2ZM8 11l3 3 5-5",
  playback: "M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0ZM10 8v8l6-4Z",
  catalog: "M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z",
  users: "M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0Zm0 0v12a8 3 0 1 0 16 0V6M4 12a8 3 0 1 0 16 0",
  edge: "M13 2 4 14h7l-1 8 10-13h-8Z",
  clock: "M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0Zm9-5v5l4 2",
  check: "M3 13l6 6L21 5",
  copy: "M9 9h12v12H9ZM4 15H3V3h12v1",
  plus: "M12 4v16M4 12h16",
  minus: "M4 12h16",
};
paths.index = paths.search;
export const icon = (k) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${Object.hasOwn(paths, k) ? paths[k] : paths.gateway}"/></svg>`;
export const esc = (v) =>
  String(v).replace(
    /[<>&"']/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[c],
  );
export const tools = {
  atlas: ["Dilly Atlas", "Explore service ownership and trace the impact of a failure."],
  twin: ["Digital Twin", "Run a what-if scenario before committing resources."],
  mission: ["Mission Control", "Review capacity changes and approve a simulated recovery."],
  incident: ["Incident Commander", "Track the incident and prepare a customer update."],
  handoff: ["Dilly Handoff", "Give the next shift a clear record of what needs attention."],
  deals: ["Deal Room", "Check a contract against six sample review rules."],
};
export const button = (act, text, glyph, cls = "", extra = "") =>
  `<button type="button" class="btn ${cls}" data-do="${act}" ${extra}>${glyph ? icon(glyph) : ""}${text}</button>`;
export const go = (route, text, cls = "") =>
  `<a class="btn ${cls}" href="#${route}">${text}${icon("arrow")}</a>`;
export const tiny = (act, glyph, label, extra = "") =>
  `<button class="square" data-do="${act}" aria-label="${label}" title="${label}" ${extra}>${icon(glyph)}</button>`;
export function save(file, content, type = "text/plain") {
  const a = document.createElement("a");
  a.download = file;
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
