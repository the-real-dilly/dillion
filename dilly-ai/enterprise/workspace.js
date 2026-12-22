import {
  sample,
  catalog,
  levels,
  upstream,
  simulate,
  scan,
  exampleContract,
  number as num,
  usd,
  stateNames,
} from "./model.js?v=1";
import { icon, esc, tools, button as btn, go, tiny, save } from "./ui.js?v=1";

const $ = (s) => document.querySelector(s),
  sheet = $("#sheet"),
  desk = $("#desk");
const now = () => new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
const actions = (...items) => `<div class="actions">${items.join("")}</div>`;
const tag = (level, label = stateNames[level]) => `<span class="tag c${level}">${label}</span>`;
const label = (k, v) => `<div class="pair"><span>${k}</span><b>${esc(v)}</b></div>`;
const find = (id) => snapshot().services.find((s) => s.id === id);
const snapshot = () => simulate(project, scenario, applied);
const countLinks = () => project.services.reduce((n, s) => n + s.dependsOn.length, 0);
const records = () => log.map((row) => row.join(" · ")).join("\n");
const ticket = () => (resolved ? "Resolved" : acknowledged ? "Investigating" : "Open");
const heading = (name, copy) => `<div class="section-title"><h2>${name}</h2>${copy || ""}</div>`;
let page,
  project = sample,
  scenario,
  applied,
  selected,
  log,
  incidentOwner,
  acknowledged,
  resolved,
  entryImpact,
  review;
let transfer,
  handoff,
  question = "",
  listMode = false,
  zoom = 1,
  noticeTimer,
  sourceText = "",
  fileCandidate;
let agreement = exampleContract,
  findings = scan(agreement),
  decisions = new Map();

function reset() {
  scenario = { scale: 100, degraded: "" };
  applied = [];
  log = [];
  review = false;
  selected = snapshot().minimum.id;
  question = "";
  zoom = 1;
  listMode = false;
  transfer = { from: "", to: "", notes: "" };
  handoff = null;
  newIncident();
}
function newIncident() {
  const r = snapshot();
  acknowledged = resolved = false;
  entryImpact = r.atRisk;
  incidentOwner = r.minimum.owner;
  record(
    entryImpact
      ? `Capacity alert on ${r.minimum.name}. ${num(entryImpact)} sessions at risk.`
      : "Capacity check complete. No active overload.",
  );
}
function record(line) {
  log.push([now(), line]);
  if (handoff) handoff.stale = true;
}
function notify(txt) {
  $("#toast").textContent = txt;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($("#toast").textContent = ""), 3200);
}
function dialog(title, html) {
  sheet.innerHTML =
    heading(`<span id="sheet-title">${title}</span>`, tiny("close", "close", "Close")) + html;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
function close() {
  sheet.close();
}
function textSheet(title, data, file, extra = "") {
  sourceText = data;
  dialog(
    title,
    `<pre>${esc(data)}</pre>${actions(btn("copy", "Copy", "copy"), btn("download", "Download", "save", "primary", `data-file="${file}"`), extra)}`,
  );
}
function drawer(open) {
  if (open) {
    $("#rail").classList.add("open");
    $("#shade").hidden = false;
    $("#rail a").focus();
  } else {
    $("#rail").classList.remove("open");
    $("#shade").hidden = true;
  }
  $("#menu")?.setAttribute("aria-expanded", open);
}
function shell() {
  const r = snapshot();
  $("#rail").innerHTML =
    `<a class="brand" href="../"><img src="../assets/mark.svg" alt="">Dilly AI <small>2.0</small></a>
 <div class="rail-title">Enterprise</div>
 <nav>${Object.entries(tools)
   .map(
     ([key, [title]]) =>
       `<a href="#${key}" ${page === key ? 'aria-current="page"' : ""}>${icon(key)}${title}${key === "incident" && !resolved && entryImpact ? "<em>1</em>" : ""}</a>`,
   )
   .join("")}</nav>
 <div class="rail-foot"><button data-do="import">${icon("import")}Import services</button>
 <button data-do="about">${icon("identity")}Data & privacy</button>
 <a href="../#lab">${icon("back")}Back to AI Lab</a></div>`;
  $("#top").innerHTML =
    `<button id="menu" class="square" data-do="menu" aria-label="Navigation" aria-expanded="false">${icon("menu")}</button>
 <div class="project">${icon("catalog")}<strong>${esc(project.project)}</strong><span>${project === sample ? "Sample data" : "Local data"}</span></div>
 ${tiny("reset", "reset", "Reset simulation")}${btn("brief", "Launch brief", "brief", "brief")}`;
  document.title = tools[page][0] + " · Dilly AI Enterprise";
  const contextual = page !== "deals" && page !== "atlas";
  desk.innerHTML = `<div class="intro"><div><h1>${tools[page][0]}</h1><p>${tools[page][1]}</p></div>
 ${page === "atlas" ? go("twin", "Simulate launch", "primary") : contextual ? tag(r.atRisk ? 2 : 0, r.atRisk ? "Capacity risk" : "Within capacity") : ""}</div><section id="content"></section>`;
  ({ atlas, twin, mission, incident, handoff: shift, deals })[page]();
}
function route() {
  drawer(false);
  close();
  const key = location.hash.slice(1);
  page = Object.hasOwn(tools, key) ? key : "atlas";
  shell();
  window.scrollTo(0, 0);
}
function stats(r) {
  return `<div class="stats">${[
    ["Demand", num(r.demand), "concurrent sessions"],
    ["Capacity", num(r.minimum.capacity), esc(r.minimum.name)],
    ["At risk", num(r.atRisk), r.atRisk ? "sessions above limit" : "no overload"],
    ["Extra cost", usd(r.spent) + "/h", "simulated spend"],
  ]
    .map(
      ([a, b, c], i) =>
        `<div><small>${a}</small><b class="${i === 2 ? (r.atRisk ? "c2" : "c0") : ""}">${b}</b><small>${c}</small></div>`,
    )
    .join("")}</div>`;
}
function mapView(r) {
  const impacted = new Set(upstream(r.services, selected).map((s) => s.id));
  const cols = levels(project);
  const width = cols.length * 176 + 10;
  const height = Math.max(404, Math.max(...cols.map((c) => c.length)) * 116 + 26);
  const points = new Map();
  cols.forEach((col, c) =>
    col.forEach((s, j) => points.set(s.id, { x: 93 + c * 176, y: (height * (j + 0.5)) / col.length })),
  );
  const links = r.services
    .map((s) => {
      const a = points.get(s.id);
      return s.dependsOn
        .map((id) => {
          const b = points.get(id),
            x = (a.x + b.x) * 0.5;
          const lit = s.id === selected || id === selected || (impacted.has(s.id) && impacted.has(id));
          const d = `M${a.x + 63} ${a.y} C ${x + 7} ${a.y} ${x - 7} ${b.y} ${b.x - 63} ${b.y}`;
          return `<path class="wire ${lit ? "lit" : ""}" d="${d}"/>${lit ? `<circle class="packet" r="2.6"><animateMotion dur="2.3s" repeatCount="indefinite" path="${d}"/></circle>` : ""}`;
        })
        .join("");
    })
    .join("");
  return `<div class="space" id="space" tabindex="0" aria-label="Service dependencies. Select a service for details.">
 <div class="map" style="min-width:${width * zoom}px;height:${height * zoom}px">
 <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">${links}</svg>
 ${r.services
   .map((s) => {
     const p = points.get(s.id);
     return `<button data-node="${s.id}" aria-pressed="${s.id === selected}" class="node c${s.status} ${impacted.has(s.id) ? "dependent" : ""}" style="left:${(p.x / width) * 100}%;top:${(p.y / height) * 100}%;width:${126 * zoom}px;--scale:${zoom}">
   <i>${icon(s.id)}</i><span>${esc(s.name)}</span><small>${s.load}% load</small></button>`;
   })
   .join("")}</div></div>`;
}
function serviceList(items) {
  return `<div class="services">${items.map((s) => `<button data-node="${s.id}" aria-pressed="${selected === s.id}"><i class="c${s.status}">${icon(s.id)}</i><span><b>${esc(s.name)}</b><small>${esc(s.owner)}</small></span>${tag(s.status, s.load + "%")}${icon("north")}</button>`).join("")}</div>`;
}
function evidence(s) {
  const impact = upstream(project.services, s.id);
  return `<aside class="box detail" id="detail">
 <div class="service-head"><i class="c${s.status}">${icon(s.id)}</i>${tag(s.status)}</div>
 <h2>${esc(s.name)}</h2><p>${esc(s.description)}</p>
 <div class="owner">${icon("team")}<div><small>Owning team</small><b>${esc(s.owner)}</b></div></div>
 ${label("Capacity used", s.load + "%")}<div class="meter c${s.status}"><i style="width:${Math.min(100, s.load)}%"></i></div>
 ${label("Session limit", num(s.capacity))}${label("Upstream services", impact.length)}
 <div class="sources"><small>Evidence</small>
 <button data-do="source" data-kind="owner">${icon("brief")}Service directory ${icon("north")}</button>
 <button data-do="source" data-kind="capacity">${icon("mission")}Capacity model ${icon("north")}</button></div>
 ${btn("degrade", "Simulate 50% loss", "twin", "full")}
 </aside>`;
}
function source(kind) {
  const s = find(selected),
    r = snapshot();
  const names = (ids) => ids.map((id) => find(id).name).join(", ") || "None";
  const lines =
    kind === "owner"
      ? [
          s.description,
          `Owner · ${s.owner}`,
          `Direct dependencies · ${names(s.dependsOn)}`,
          `All upstream services · ${names(upstream(project.services, s.id).map((i) => i.id))}`,
        ]
      : [
          `Baseline · ${num(s.base + s.lost)} sessions`,
          `Simulated loss · ${num(s.lost)} sessions`,
          `Added · ${s.blocks} × ${num(s.block)} sessions`,
          `Effective capacity · ${num(s.capacity)} sessions`,
          `Demand · ${num(r.demand)} sessions`,
          `Load · ${s.load}% rounded up`,
          `Extra capacity · ${usd(s.price)} per block per hour`,
        ];
  dialog(
    kind === "owner" ? "Service directory" : "Capacity model",
    `<p>${esc(project.project)} · ${project === sample ? "Sample record" : "Imported record"}</p><h3>${esc(s.name)}</h3><pre>${esc(lines.join("\n\n"))}</pre>`,
  );
}
// Match whole aliases, preferring a specific name over a shared keyword.
function matchService(r, query) {
  const normalize = (value) =>
    " " +
    value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim() +
    " ";
  const q = normalize(query);
  let match,
    length = 2;
  for (const s of r.services) {
    for (const name of [s.name, s.id, s.owner, ...s.tags.split(" ")]) {
      const alias = normalize(name);
      if (alias.length > length && q.includes(alias)) {
        match = s;
        length = alias.length;
      }
    }
  }
  return match;
}
function answer(r) {
  const q = question.toLowerCase();
  if (!q) return "";
  const s = find(selected);
  const matches = matchService(r, q);
  const issue = /risk|limit|outage|bottleneck|block|launch|capacity|impact|down/.test(q);
  const topic = matches || (issue ? r.minimum : s);
  const byOwner = /who|owner|team/.test(q);
  let text;
  if (!matches && !issue && !/cost|spend|price/.test(q))
    return (
      '<div class="answer">' +
      icon("star") +
      "<div>No match in this service directory. Try a service name, team, cost or launch risk.</div>" +
      tiny("dismiss", "close", "Clear answer") +
      "</div>"
    );
  if (byOwner) text = topic.owner + " owns " + topic.name + ". " + topic.description;
  else if (/depend|impact|upstream/.test(q)) {
    const affected = upstream(project.services, topic.id);
    text = `${topic.name} has ${affected.length} upstream services. ${affected.map((x) => x.name).join(", ")}`;
  } else if (/cost|spend|price/.test(q))
    text = `The proposed changes add ${usd(r.cost)} per hour. Existing extra capacity costs ${usd(r.spent)} per hour.`;
  else if (matches || issue)
    text = `${topic.name} can support ${num(topic.capacity)} sessions against a forecast of ${num(r.demand)}. ${topic.status === 2 ? num(r.demand - topic.capacity) + " exceed this limit." : "Demand fits this limit."}`;
  else
    text =
      "Try an owner, service, downstream impact, cost or launch risk. Atlas searches the loaded service records.";
  return `<div class="answer">${icon("star")}<div>${esc(text)} ${btn("source", "Evidence", "north", "link", `data-kind="${byOwner || /depend|impact|upstream/.test(q) ? "owner" : "capacity"}"`)}</div>${tiny("dismiss", "close", "Clear answer")}</div>`;
}
function atlas(keep = false) {
  const r = snapshot();
  const offset = keep && $("#space") ? [$("#space").scrollLeft, $("#space").scrollTop] : null;
  $("#content").innerHTML =
    `<form class="ask" id="ask">${icon("star")}<input id="query" required maxlength="160" aria-label="Ask Atlas about these services" placeholder="Ask about services or risk…" autocomplete="off"><kbd>/</kbd><button aria-label="Ask Atlas">${icon("send")}</button></form>
 <div class="suggest">${["Who owns playback?", "What blocks launch?", "What depends on the edge?"].map((q) => `<button data-query="${q}">${q}</button>`).join("")}</div>
 ${answer(r)}
 <div class="atlas-grid"><div class="box network">
 ${heading("Service map", `<div class="segment">${tiny("map", "graph", "Map view", `aria-pressed="${!listMode}"`)}${tiny("list", "list", "List view", `aria-pressed="${listMode}"`)}</div>`)}
 <p class="meta">${r.services.length} services · ${countLinks()} dependencies</p>
 ${listMode ? serviceList(r.services) : mapView(r)}
 <div class="map-foot"><div class="legend">${stateNames.map((name, i) => `<span class="c${i}">${r.services.filter((s) => s.status === i).length} ${name}</span>`).join("")}</div>
 ${listMode ? "" : `<div class="segment">${tiny("less", "minus", "Zoom out")}${tiny("more", "plus", "Zoom in")}</div>`}</div>
 </div>${evidence(find(selected))}</div>`;
  $("#query").value = question;
  const box = $("#space");
  if (box) {
    if (offset) [box.scrollLeft, box.scrollTop] = offset;
    else {
      const node = box.querySelector("[aria-pressed=true]");
      box.scrollLeft = node.offsetLeft - box.clientWidth / 2;
      box.scrollTop = node.offsetTop - box.clientHeight / 2;
    }
  }
  $("#ask").onsubmit = (e) => {
    e.preventDefault();
    ask($("#query").value);
  };
}
function ask(q) {
  question = q.trim();
  const text = question.toLowerCase();
  const r = snapshot();
  const match = matchService(r, question);
  if (match) selected = match.id;
  else if (/launch|risk|limit|cost|outage|bottleneck|block|capacity|impact|down/.test(text))
    selected = r.minimum.id;
  atlas();
}
function twin() {
  $("#content").innerHTML =
    `<div class="box controls"><label class="scale">Audience size <output id="pct"></output>
 <input type="range" min="50" max="250" step="5" id="scale" value="${scenario.scale}"></label>
 <label>Simulate a 50% capacity loss<select id="degraded"><option value="">No failure</option>${project.services.map((s) => `<option value="${s.id}" ${s.id === scenario.degraded ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>
 ${btn("scenario", "Run simulation", "twin", "primary")}</div>
 <div id="forecast"></div>`;
  function show() {
    const next = { scale: +$("#scale").value, degraded: $("#degraded").value };
    const same = scenario.scale === next.scale && scenario.degraded === next.degraded;
    const r = simulate(project, next, same ? applied : []);
    $("#pct").textContent = next.scale + "%";
    $("#forecast").innerHTML =
      stats(r) +
      `<div class="box pad">${heading("Capacity forecast", tag(r.atRisk ? 2 : 0, same ? "Current simulation" : "Preview"))}
  <p>${same ? "" : "Running a new scenario resets the incident and simulated approvals. "}Each service must support the projected audience. The smallest limit sets total capacity.</p>
  <div class="bars">${r.services
    .slice()
    .sort((a, b) => b.load - a.load)
    .map(
      (s) =>
        `<div><b>${esc(s.name)}</b><div class="meter c${s.status}"><i style="width:${Math.min(100, s.load)}%"></i></div><strong class="c${s.status}">${s.load}%</strong></div>`,
    )
    .join("")}</div>
  ${actions(`<strong>${usd(r.cost)}/h to restore headroom</strong>`, same ? go("mission", "Review plan", "primary") : btn("scenario", "Run simulation", "arrow", "primary"))}</div>`;
  }
  $("#scale").oninput = show;
  $("#degraded").onchange = show;
  show();
}
function mission() {
  const r = snapshot();
  $("#content").innerHTML =
    stats(r) +
    `<div class="box pad">${heading("Recovery plan", tag(review ? 1 : r.plan.length ? 2 : 0, review ? "In review" : r.plan.length ? "Draft" : "No changes needed"))}
 <p>Services at 85% load or above get enough whole capacity blocks to target 80% load. Costs are hourly estimates. No infrastructure changes are made.</p>
 ${r.plan.map((s) => `<article class="step"><i class="c${s.status}">${icon(s.id)}</i><div><b>${esc(s.name)} · ${esc(s.owner)}</b><p>Add ${s.blocks} × ${num(s.block)} sessions · ${num(s.capacity)} to ${num(s.after)}</p></div><strong>+${usd(s.cost)}/h</strong></article>`).join("")}
 ${actions(r.plan.length ? (review ? btn("approve", "Review & approve", "check", "primary") : btn("review", "Request review", "team", "primary")) : go("incident", "Check incident", "primary"), review ? btn("reject", "Return to draft") : applied.length ? btn("rollback", "Roll back", "reset") : "", go("twin", "Adjust scenario"))}</div>` +
    timeline();
}
function timeline() {
  return `<div class="box pad">${heading("Activity log", tag(0, "Local only"))}<ol class="timeline">${log
    .slice()
    .reverse()
    .map(([t, e]) => `<li><time>${esc(t)}</time><span>${esc(e)}</span></li>`)
    .join("")}</ol></div>`;
}
function incident() {
  const r = snapshot();
  $("#content").innerHTML =
    `<div class="box pad">${heading(entryImpact ? "Premiere capacity alert" : "Launch monitoring", tag(resolved || !entryImpact ? 0 : r.atRisk ? 2 : 1, entryImpact ? ticket() : "Monitoring"))}
 <p>${esc(incidentOwner)} · ${num(entryImpact)} sessions at risk on detection · ${num(r.atRisk)} now</p>
 ${actions(entryImpact && !acknowledged ? btn("ack", "Acknowledge", "check", "primary") : "", acknowledged && !resolved && !r.atRisk ? btn("resolve", "Resolve incident", "check", "primary") : "", go("mission", "Recovery plan"), btn("status", "Draft update", "brief"), go("handoff", "Hand off"))}</div>
 <div class="box pad"><form id="note"><label>Log a shift update<input name="note" maxlength="360" placeholder="What changed? Who is following up?" required></label>${btn("note", "Add update", "plus")}</form></div>` +
    timeline();
  $("#note").onsubmit = (e) => {
    e.preventDefault();
    const note = $("#note").elements.note.value.trim();
    if (note) {
      record(note);
      shell();
    }
  };
}
function statusText() {
  const r = snapshot();
  return (
    `DRAFT · ${project.project} · ${now()}\n\n` +
    (resolved
      ? "We have resolved the capacity alert. We will continue monitoring during the launch."
      : r.atRisk
        ? "We are investigating a capacity issue that may prevent some viewers from starting playback at peak demand."
        : entryImpact
          ? "Capacity has been restored in the simulation. We are verifying that playback is stable."
          : "We are monitoring launch readiness. No capacity alert is active.") +
    "\n\nReview this simulation draft before sharing."
  );
}
function tasks() {
  const r = snapshot();
  return [
    ...(entryImpact && !acknowledged ? [incidentOwner + " · Acknowledge the incident."] : []),
    ...r.plan.map(
      (s) =>
        `${s.owner} · ${review ? "Review" : "Propose"} ${s.blocks} extra ${s.blocks === 1 ? "block" : "blocks"} for ${s.name} (+${usd(s.cost)}/h).`,
    ),
    ...(!r.atRisk && !resolved && entryImpact
      ? [incidentOwner + " · Verify recovery and resolve the incident."]
      : []),
    ...(!r.atRisk
      ? [r.minimum.owner + " · Monitor " + r.minimum.name + " at " + r.minimum.load + "% load."]
      : []),
  ];
}
function brief() {
  const r = snapshot();
  return [
    project.project + " · Launch brief",
    new Date().toLocaleString() +
      " · " +
      (project === sample ? "Sample data" : "Local data") +
      " · Simulation",
    "",
    r.atRisk
      ? "HOLD · Demand exceeds capacity."
      : r.plan.length
        ? "REVIEW · Limited headroom."
        : "READY · Within modeled capacity.",
    `${num(r.demand)} planned sessions · ${num(r.atRisk)} at risk`,
    `Lowest limit · ${r.minimum.name}, ${num(r.minimum.capacity)} sessions, owned by ${r.minimum.owner}`,
    `Extra cost · ${usd(r.spent)}/h applied, ${usd(r.cost)}/h proposed`,
    `Approval · ${review ? "Pending" : applied.length ? "Simulated changes applied" : r.plan.length ? "Draft" : "None needed"}`,
    "",
    "Next actions",
    ...tasks().map((t) => "• " + t),
    "",
    "Evidence · Service directory and capacity model",
    ...r.services.map((s) => `${s.name} · ${s.owner} · ${num(s.capacity)} sessions · ${s.load}% load`),
    "",
    "Assumption · All required services must support the same reference traffic mix. This model does not measure production traffic.",
  ].join("\n");
}
function shift() {
  const r = snapshot();
  const outdated = handoff?.stale;
  $("#content").innerHTML =
    `<div class="box pad">${heading("Shift details", tag(outdated ? 1 : 0, outdated ? "Needs refresh" : handoff?.accepted ? "Acknowledged" : handoff ? "Awaiting acknowledgment" : "Draft"))}
 <form id="shift"><div class="two">
 <label>Outgoing lead<input required name="from" maxlength="60" value="${esc(transfer.from)}" placeholder="Your name"></label>
 <label>Incoming lead<input required name="to" maxlength="60" value="${esc(transfer.to)}" placeholder="Next shift lead"></label></div>
 <label>Context for the next shift<textarea name="notes" maxlength="1500" rows="3" placeholder="Follow-ups, deadlines or things to watch…">${esc(transfer.notes)}</textarea></label>
 <div class="summary">${label("Incident", entryImpact ? ticket() : "Monitoring")}${label("At risk", num(r.atRisk) + " sessions")}${label("Approvals", review ? "Review pending" : r.plan.length ? "Draft plan" : "None pending")}</div>
 <h3>Next actions</h3><ul>${tasks()
   .map((t) => `<li>${esc(t)}</li>`)
   .join("")}</ul>
 <p>Includes the activity log. Save a handoff file to share with the next shift. Names are self-reported and receipts are local. Nothing is sent automatically.</p>
 ${actions(btn("prepare", handoff ? "Refresh handoff" : "Prepare handoff", "handoff", "primary"), handoff ? btn("view-transfer", "View handoff", "brief") : "", handoff && !handoff.accepted ? btn("accept", "Acknowledge receipt", "check", "", "id=accept") : "", btn("open-transfer", "Open handoff file", "import"))}</form></div>` +
    timeline();
  const form = $("#shift");
  const setStatus = () => {
    if ($("#accept")) $("#accept").disabled = !!handoff.stale;
  };
  setStatus();
  form.oninput = (e) => {
    transfer[e.target.name] = e.target.value;
    if (handoff) {
      handoff.stale = true;
      setStatus();
      $("#content .tag").textContent = "Needs refresh";
      $("#content .tag").className = "tag c1";
    }
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!transfer.from.trim() || !transfer.to.trim()) return notify("Enter both shift leads.");
    if (transfer.from.trim().toLowerCase() === transfer.to.trim().toLowerCase())
      return notify("Enter two different shift leads.");
    record(`Handoff prepared by ${transfer.from} for ${transfer.to}.`);
    handoff = {
      ...transfer,
      ref: crypto.randomUUID(),
      body: `${project.project} · Shift handoff · Simulation\n${new Date().toLocaleString()}\n${transfer.from} → ${transfer.to}\n\nIncident · ${entryImpact ? ticket() : "Monitoring"}\nAt risk · ${num(r.atRisk)} sessions\nApprovals · ${review ? "Pending" : r.plan.length ? "Draft plan" : "None pending"}\n\nNext actions\n${tasks()
        .map((t) => "• " + t)
        .join("\n")}\n\nShift notes\n${transfer.notes || "No extra notes."}\n\nActivity log\n${records()}`,
    };
    shift();
    viewTransfer();
  };
}
function viewTransfer() {
  const status = handoff.stale
    ? "OUTDATED · Refresh before handing off."
    : handoff.accepted
      ? "Acknowledged locally by " + handoff.to + " at " + handoff.accepted
      : "Awaiting acknowledgment";
  textSheet(
    "Shift handoff",
    status + "\nRef · " + handoff.ref + "\n\n" + handoff.body,
    "dilly-handoff.txt",
    handoff.stale || handoff.accepted ? "" : btn("bundle", "Save handoff file", "handoff"),
  );
}
let incoming;
function openTransfer() {
  incoming = null;
  dialog(
    "Open handoff file",
    '<p>Open a Dilly Handoff JSON file from a teammate. This copy is independent of your simulation. Check with the sender for changes before acknowledging it.</p><label>Handoff file<input id="handoff-file" type="file" accept=".json,application/json"></label><p id="check" role="status"></p>',
  );
  $("#handoff-file").onchange = async (e) => {
    const input = e.target,
      file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 500000) throw Error();
      const data = JSON.parse(await file.text());
      if (!input.isConnected || input.files[0] !== file) return;
      if (
        data?.format !== "dilly-handoff-v1" ||
        typeof data.ref !== "string" ||
        !/^[-a-f0-9]{36}$/.test(data.ref) ||
        ![data.from, data.to].every(
          (v) => typeof v === "string" && v.trim() && v.length <= 60 && !/[\r\n]/.test(v),
        ) ||
        typeof data.body !== "string" ||
        !data.body.trim()
      )
        throw Error();
      incoming = data;
      textSheet(
        "Incoming handoff",
        "Unverified snapshot · " + data.from + " → " + data.to + "\nRef · " + data.ref + "\n\n" + data.body,
        "incoming-handoff.txt",
        btn("receipt", "Acknowledge this copy", "check"),
      );
    } catch {
      if (input.isConnected && input.files[0] === file)
        $("#check").textContent = "Choose a valid Dilly Handoff JSON file under 500 KB.";
    }
  };
}
function saveTransfer() {
  if (!handoff || handoff.stale || handoff.accepted) return;
  const { ref, from, to, body } = handoff;
  const file = JSON.stringify({ format: "dilly-handoff-v1", ref, from, to, body });
  if (new Blob([file]).size > 500000)
    return notify("This log is too long for a handoff file. Download the text instead.");
  save("dilly-handoff.json", file, "application/json");
}
function deals() {
  $("#content").innerHTML = `<div class="box pad">${heading("Clause review", tag(0, "Local only"))}
 <p>Paste an excerpt without confidential details. Simple patterns highlight potential issues for human review. This is not legal advice.</p>
 <label>Agreement text<textarea id="agreement" rows="6" maxlength="30000">${esc(agreement)}</textarea></label>
 ${actions(btn("scan", "Review clauses", "search", "primary"), btn("demo", "Load example"), btn("erase", "Clear text"))}</div>
 <div id="findings"></div>`;
  $("#agreement").oninput = () => {
    agreement = $("#agreement").value;
    decisions.clear();
    findings = [];
    $("#findings").replaceChildren();
  };
  showFindings();
}
function showFindings() {
  $("#findings").innerHTML =
    `<div class="box pad">${heading(findings.length + " flagged clauses", findings.length ? btn("deal-report", "Export review", "save") : "")}
 ${findings.length ? findings.map((f, i) => `<article class="finding"><div>${tag(f.level === "High" ? 2 : 1, f.level)} <b>${f.name} · ${f.owner}</b></div><blockquote>${esc(f.excerpt)}</blockquote><p>${f.action}</p><label>Review decision<select data-finding="${i}">${["Open", "Escalate", "Reviewed"].map((v) => `<option ${decisions.get(i) === v ? "selected" : ""}>${v}</option>`).join("")}</select></label></article>`).join("") : "<p>No matches under the six sample rules. Review the full agreement with a qualified professional.</p>"}</div>`;
}

function confirmAction(title, description, act, label) {
  dialog(
    title,
    `<p>${esc(description)}</p>${actions(btn("close", "Cancel"), btn(act, label, "check", "primary"))}`,
  );
}
function importDialog() {
  fileCandidate = null;
  dialog(
    "Import a service map",
    `<p>Use a JSON service catalog. The file stays in this tab. Importing replaces this simulation, including handoffs.</p>
 <p>Start with the sample file. Use 1–24 services with unique IDs and up to eight dependencies each. Capacity and block size are concurrent sessions. Price is dollars per block per hour.</p>
 <label>Local JSON file<input type="file" id="catalog" accept=".json,application/json"></label><p id="validation" role="status"></p>
 ${actions(btn("template", "Download example", "save"), btn("load", "Replace workspace", "import", "primary", "disabled id=load"))}`,
  );
  $("#catalog").onchange = async (e) => {
    const input = e.target,
      file = input.files[0];
    fileCandidate = null;
    $("#load").disabled = true;
    if (!file) return;
    try {
      if (file.size > 200000) throw Error("Choose a JSON file under 200 KB.");
      const parsed = catalog(JSON.parse(await file.text()));
      if (!input.isConnected || input.files[0] !== file) return;
      fileCandidate = parsed;
      $("#load").disabled = false;
      $("#validation").textContent = parsed.project + " · " + parsed.services.length + " services ready.";
    } catch (err) {
      if (input.isConnected)
        $("#validation").textContent =
          err instanceof SyntaxError ? "Invalid JSON. Check the example file." : err.message;
    }
  };
}
function runScenario(scale, degraded) {
  if (scenario.scale === scale && scenario.degraded === degraded) return (location.hash = "mission");
  scenario = { scale, degraded };
  applied = [];
  review = false;
  record(
    `Simulation · ${scale}% audience, ${degraded ? "50% loss on " + find(degraded).name : "no failure"}. Previous capacity changes cleared.`,
  );
  newIncident();
  selected = snapshot().minimum.id;
  if (page === "twin") shell();
  else location.hash = "twin";
}
function toggleView(mode) {
  listMode = mode;
  atlas();
}
const handlers = {
  menu: () => drawer(true),
  close,
  import: importDialog,
  template: () => save("dilly-services.json", JSON.stringify(sample, null, 2), "application/json"),
  load: () => {
    if (!fileCandidate) return;
    project = fileCandidate;
    fileCandidate = null;
    close();
    reset();
    if (page === "atlas") shell();
    else location.hash = "atlas";
  },
  reset: () =>
    confirmAction(
      "Reset this workspace?",
      "Return to the sample company and clear imported services, shift notes, contract text and simulation history.",
      "restart",
      "Reset workspace",
    ),
  restart: () => {
    project = sample;
    agreement = exampleContract;
    decisions.clear();
    findings = scan(agreement);
    reset();
    close();
    route();
  },
  about: () =>
    dialog(
      "Local enterprise demo",
      `<p>This preview runs in your browser. Atlas matches keywords against the current service directory. The simulator uses capacity arithmetic and Deal Room uses sample review rules.</p>
 <p>There are no connected company systems, external AI requests, verified identities or shared records. All approvals and acknowledgments are simulated. Reloading clears changes.</p>
 <p>Use non-sensitive sample data. Copy or download only the reports you want to keep. Downloads remain on your device.</p>`,
    ),
  copy: async () => {
    try {
      await navigator.clipboard.writeText(sourceText);
      notify("Copied to clipboard");
    } catch {
      const range = document.createRange();
      range.selectNodeContents(sheet.querySelector("pre"));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      notify("Text selected. Use Copy.");
    }
  },
  download: (b) => save(b.dataset.file, sourceText),
  brief: () => textSheet("Launch brief", brief(), "dilly-launch-brief.txt"),
  map: () => toggleView(false),
  list: () => toggleView(true),
  more: () => {
    zoom = Math.min(1.6, zoom + 0.15);
    atlas();
  },
  less: () => {
    zoom = Math.max(0.8, zoom - 0.15);
    atlas();
  },
  dismiss: () => {
    question = "";
    atlas(true);
  },
  source: (b) => source(b.dataset.kind),
  degrade: () => runScenario(scenario.scale, selected),
  scenario: () => runScenario(+$("#scale").value, $("#degraded").value),
  review: () => {
    review = true;
    record("Capacity plan submitted for review · " + usd(snapshot().cost) + "/h.");
    shell();
  },
  reject: () => {
    review = false;
    record("Plan returned to draft.");
    shell();
  },
  approve: () =>
    confirmAction(
      "Approve simulated change?",
      `Apply ${snapshot().plan.length} changes for an extra ${usd(snapshot().cost)} per hour in this simulation. No external systems or payments are involved.`,
      "apply",
      "Apply in simulation",
    ),
  apply: () => {
    if (!review) return;
    applied = snapshot().plan;
    review = false;
    record(
      "Simulation approved · " +
        applied.map((s) => s.name + " +" + s.blocks + (s.blocks === 1 ? " block" : " blocks")).join(", ") +
        ".",
    );
    close();
    shell();
    notify("Recovery simulated");
  },
  rollback: () => {
    applied = [];
    review = false;
    record("Simulated capacity changes rolled back.");
    newIncident();
    shell();
  },
  ack: () => {
    acknowledged = true;
    record(incidentOwner + " acknowledged the simulated incident.");
    shell();
  },
  resolve: () => {
    if (snapshot().atRisk || !acknowledged) return;
    resolved = true;
    record("Recovery verified. Simulated incident resolved.");
    shell();
  },
  note: () => $("#note").requestSubmit(),
  status: () => textSheet("Customer update", statusText(), "dilly-update-draft.txt"),
  "open-transfer": openTransfer,
  bundle: saveTransfer,
  receipt: () =>
    confirmAction(
      "Acknowledge this file?",
      "Create a local receipt as " +
        incoming.to +
        ". Names and file contents are unverified. Share your receipt manually.",
      "confirm-file",
      "Create receipt",
    ),
  "confirm-file": () =>
    textSheet(
      "Handoff receipt",
      "Dilly Handoff · Self-reported receipt\nRef · " +
        incoming.ref +
        "\n" +
        incoming.from +
        " → " +
        incoming.to +
        "\nAcknowledged locally by " +
        incoming.to +
        " · " +
        new Date().toISOString() +
        "\n\nReceived snapshot\n" +
        incoming.body,
      "dilly-receipt.txt",
    ),
  prepare: () => $("#shift").requestSubmit(),
  "view-transfer": viewTransfer,
  accept: () =>
    confirmAction(
      "Confirm receipt",
      `Record a local acknowledgment for ${handoff.to}? This does not verify identity or contact the recipient.`,
      "received",
      "Acknowledge locally",
    ),
  received: () => {
    if (!handoff || handoff.stale || handoff.accepted) return;
    handoff.accepted = now();
    log.push([handoff.accepted, "Handoff acknowledged locally by " + handoff.to + "."]);
    close();
    shift();
    notify("Receipt recorded in this tab");
  },
  scan: () => {
    decisions.clear();
    findings = scan(agreement);
    showFindings();
    $("#findings").scrollIntoView({ block: "nearest" });
  },
  erase: () => {
    agreement = "";
    decisions.clear();
    findings = [];
    deals();
    $("#agreement").focus();
  },
  demo: () => {
    agreement = exampleContract;
    findings = scan(agreement);
    decisions.clear();
    deals();
  },
  "deal-report": () =>
    textSheet(
      "Review summary",
      "Deal Room · Sample rules · Human review required\n\n" +
        findings
          .map((f, i) =>
            [
              f.level + " · " + f.name + " · " + f.owner,
              decisions.get(i) || "Open",
              f.excerpt,
              f.action,
            ].join("\n"),
          )
          .join("\n\n"),
      "dilly-review.txt",
    ),
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("a,button");
  if (!b) return;
  if (b.hasAttribute("data-do")) {
    handlers[b.dataset.do](b);
    return;
  }
  if (b.dataset.node) {
    selected = b.dataset.node;
    question = "";
    atlas(true);
    const node = $('[data-node="' + selected + '"]');
    node?.focus({ preventScroll: true });
    if (innerWidth <= 960) $("#detail").scrollIntoView({ block: "nearest" });
  }
  if (b.dataset.query) ask(b.dataset.query);
  if (b.closest("nav") && b.hash === "#" + page) drawer(false);
});
document.addEventListener("change", (e) => {
  if (e.target.matches("[data-finding]")) decisions.set(+e.target.dataset.finding, e.target.value);
});
document.addEventListener("keydown", (e) => {
  if (sheet.open) return;
  if (e.key === "Escape") drawer(false);
  if (e.target.matches("input,textarea,select")) return;
  if (e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key === "k")) {
    e.preventDefault();
    if (page !== "atlas") location.hash = "atlas";
    else $("#query").focus();
  }
});
$("#shade").onclick = () => drawer(false);
sheet.onclose = () => {
  if (!sheet.open) {
    sourceText = "";
    incoming = null;
    sheet.replaceChildren();
  }
};
window.addEventListener("hashchange", route);
reset();
route();
