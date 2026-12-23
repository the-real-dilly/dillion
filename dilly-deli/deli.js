import { brand, icon, esc, mediaUrl } from "./icons.js?v=1";
import { atmosphere } from "./steam.js?v=1";
import { intro } from "./intro.js?v=1";
import { api, connected } from "./service.js?v=1";
import { counter } from "./counter.js?v=1";
const $ = (s) => document.querySelector(s);
const main = $("main"),
  modal = $("#modal");
const labels = {
  home: "Home",
  recipes: "Recipes",
  videos: "Videos",
  notes: "Kitchen notes",
  photos: "Gallery",
  about: "About",
  saved: "Saved",
  order: "Build a sub",
};
const storage = "dilly-deli.saved.1";
let stopEffects = () => {},
  posts = [],
  features = [],
  slide = 0,
  route = "",
  filter = "",
  timer,
  saved = new Set();
try {
  saved = new Set(JSON.parse(localStorage.getItem(storage) || "[]"));
} catch {}
const message = (txt) => {
  $("#toast").textContent = txt;
  clearTimeout(timer);
  timer = setTimeout(() => ($("#toast").textContent = ""), 2900);
};
const post = (id) => posts.find((p) => p.id === id);
const photo = (p) =>
  esc(mediaUrl(p.image, "image")?.file || mediaUrl(p.video, "video")?.poster || "media/dilly-deli.webp");
const link = (p) => "#post/" + encodeURIComponent(p.id);
const image = (p, lazy = true) =>
  `<img src="${photo(p)}" alt="" ${lazy ? 'loading="lazy"' : 'fetchpriority="high"'}>`;
function head() {
  $("#top").innerHTML =
    `<div class="wrap mast"><a href="#home" class="brand" aria-label="Dilly Deli home">${brand}</a>
 <nav id="nav" aria-label="Main">${Object.entries(labels)
   .slice(0, 6)
   .map(([key, label]) => `<a href="#${key}">${label}</a>`)
   .join("")}</nav>
 <div class="tools"><a href="#order" class="order-link">Build a sub</a><button class="round" data-do="search" aria-label="Search Dilly Deli">${icon("search")}</button>
 <a href="#saved" class="saved" aria-label="Saved recipes and posts">${icon("save")}<span>Saved</span></a>
 <button id="menu" class="round" aria-label="Menu" aria-controls="nav" aria-expanded="false" data-do="menu">${icon("menu")}</button></div></div>`;
  $("footer").innerHTML =
    `<div class="wrap foot"><a class="brand" href="#home">${brand}</a><nav aria-label="More"><a href="#about">About the deli</a><a href="../">Dilly Gaming</a><a href="../dilly-exchange/">Dilly Stock Market</a><a href="../dilly-studios.html">Dilly Studios</a><button class="replay" data-do="intro">Replay intro</button><a href="kitchen/">Kitchen editor ${icon("right")}</a></nav></div>`;
}
function toggleMenu(open = false) {
  $("#nav").classList.toggle("open", open);
  $("#menu").setAttribute("aria-expanded", open);
  $("#menu").innerHTML = icon(open ? "close" : "menu");
}
function bookmark(p, small = true) {
  const on = saved.has(p.id);
  return `<button class="bookmark ${small ? "round" : "btn soft"}" data-save="${esc(p.id)}" aria-label="${on ? "Unsave" : "Save"} ${esc(p.title)}" aria-pressed="${on}">${icon("save")}${small ? "" : "<span>" + (on ? "Saved" : "Save") + "</span>"}</button>`;
}
function watch(p) {
  return `<button class="watch" data-video="${esc(p.id)}"><span>${icon("play")}</span>Watch video</button>`;
}
function info(p) {
  return `<div class="meta">${p.time ? `<span>${icon("clock")}${esc(p.time)}</span>` : ""}${p.serves ? `<span>${icon("serve")}Serves ${esc(p.serves)}</span>` : ""}</div>`;
}
function feature() {
  const p = features[slide];
  if (!p) return "";
  const name =
    p.id === "dilly-pastrami-melt" && p.title === "The Dilly Pastrami Melt"
      ? "The Dilly<br>Pastrami Melt"
      : esc(p.title);
  const num = (n) => String(n).padStart(2, "0");
  return `<div class="hero-img">${image(p, false)}${["dilly-pastrami-melt", "roasted-tomato-soup"].includes(p.id) ? '<canvas class="steam" aria-hidden="true"></canvas>' : ""}</div>
 <div class="wrap"><div class="hero-copy" aria-live="polite">
 <div class="flag">${icon("star")} ${p.kind === "photo" ? "From my kitchen" : "Featured " + esc(p.kind)}<i></i></div>
 <h1 class="${p.title.length > 29 ? "long" : ""}">${name}</h1>
 <p>${esc(p.description)}</p>
 ${info(p)}
 <div class="actions"><a href="${link(p)}" class="btn red">${p.kind === "recipe" ? "View recipe" : p.kind === "note" ? "Read note" : p.kind === "photo" ? "View photo" : "View post"} ${icon("right")}</a>${p.video ? watch(p) : ""}</div>
 </div>
 ${features.length > 1 ? `<div class="carousel"><span>${num(slide + 1)} <i></i> ${num(features.length)}</span><button class="round" data-step="-1" aria-label="Previous feature">${icon("prev")}</button><button class="round" data-step="1" aria-label="Next feature">${icon("next")}</button></div>` : ""}</div>`;
}
function card(p, video = false) {
  const tag = video
    ? `<button class="card-thumb" data-video="${esc(p.id)}" aria-label="Play ${esc(p.title)}">${image(p)}<span class="play">${icon("play")}</span></button>`
    : `<a class="card-thumb" href="${link(p)}" tabindex="-1" aria-hidden="true">${image(p)}</a>`;
  return `<article class="card"><div class="cover">${tag}${bookmark(p)}
 ${p.kind === "photo" ? '<a class="clip" href="#photos">From my kitchen</a>' : ""}
 ${p.video && !video ? `<button class="clip" data-video="${esc(p.id)}" aria-label="Watch ${esc(p.title)}">${icon("play")}Video</button>` : ""}</div>
 <div class="line"><span class="category">${esc(p.category || labels[p.kind + "s"])}</span>${p.time ? `<span>${icon("clock")} ${esc(p.time)}</span>` : ""}</div>
 <h3><a href="${link(p)}">${esc(p.title)}</a></h3></article>`;
}
function grid(list, video = false) {
  if (!list.length)
    return `<p class="empty">${route === "saved" ? "Select the bookmark on any recipe, video or note to keep it on this device." : "No posts here yet."} <a href="#home">Back to the deli</a></p>`;
  return `<div class="cards ${video ? "videos" : ""}">${list.map((p) => card(p, video)).join("")}</div>`;
}
function section(title, key, list, more = labels[key].toLowerCase()) {
  if (!list.length) return "";
  return `<section class="shelf ${key}"><div class="wrap"><div class="shelf-head"><h2>${title}${key === "recipes" ? icon("rays") : ""}</h2>
 <a href="#${key}" class="more">View all ${more} ${icon("right")}</a></div>${grid(list, key === "videos")}</div></section>`;
}
function about(full = false) {
  return `<section class="about wrap ${full ? "full" : ""}"><img alt="Dilly Deli chef and sandwich emblem, established 2027" src="media/dilly-deli.webp" loading="lazy"><div><div class="flag">${icon("star")} Rome, New York</div>
 <h2>Welcome to Dilly Deli</h2>
 <p>A little corner of Dilly for the things we make in the kitchen. Start with a hot sandwich, put a jar of pickles in the fridge, and save a seat for someone hungry.</p>
 ${full ? "<p>Each recipe comes with an ingredient checklist and a print view. You can save favorites on this device and follow along with the video guides.</p>" : ""}
 <a class="btn red" href="#recipes">Browse recipes ${icon("right")}</a></div></section>`;
}
function home() {
  main.innerHTML = `${features.length ? `<section class="hero" aria-label="Featured posts">${feature()}</section>` : ""}
 ${section("Fresh from the kitchen", "recipes", posts.filter((p) => ["photo", "recipe"].includes(p.kind) && p !== features[0]).slice(0, 3))}
 ${section("Watch & cook", "videos", posts.filter((p) => p.video).slice(0, 2))}
 ${
   posts.some((p) => p.kind === "note")
     ? `<section class="note-band wrap"><div><div class="flag">${icon("star")} Kitchen notes</div><h2>${esc(posts.find((p) => p.kind === "note").title)}</h2>
 <p>${esc(posts.find((p) => p.kind === "note").description)}</p><a class="more" href="${link(posts.find((p) => p.kind === "note"))}">Read note ${icon("right")}</a></div>${image(posts.find((p) => p.kind === "note"))}</section>`
     : ""
 }
 ${about()}`;
}
function collection() {
  const list = posts.filter((p) =>
    route === "recipes"
      ? p.kind === "recipe"
      : route === "videos"
        ? p.video
        : route === "notes"
          ? p.kind === "note"
          : route === "photos"
            ? p.kind === "photo"
            : saved.has(p.id),
  );
  const categories = [...new Set(list.map((p) => p.category).filter(Boolean))];
  main.innerHTML = `<section class="wrap collection ${route === "photos" ? "gallery" : ""}"><div class="flag">${icon("star")} Dilly Deli</div><h1>${route === "photos" ? "From my kitchen" : labels[route]}</h1>
 ${categories.length > 1 ? `<div class="filters">${["", ...categories].map((x) => `<button data-cat="${esc(x)}" aria-pressed="${filter === x}">${esc(x) || "All"}</button>`).join("")}</div>` : ""}
 ${grid(
   list.filter((p) => !filter || p.category === filter),
   route === "videos",
 )}</section>`;
}
function paragraphs(body) {
  return String(body || "")
    .split(/\n+/)
    .filter(Boolean)
    .map((x) => `<p>${esc(x)}</p>`)
    .join("");
}
function detail(p) {
  if (!p) {
    main.innerHTML =
      '<div class="wrap collection"><h1>Post unavailable</h1><a href="#home">Back to Dilly Deli</a></div>';
    return;
  }
  const group = p.kind + "s";
  document.title = p.title + " | Dilly Deli";
  main.innerHTML = `<article class="wrap detail ${p.kind === "photo" ? "photo-detail" : ""}">
 <a class="more back" href="#${group}">${icon("left")} ${group === "photos" ? "From my kitchen" : "All " + labels[group].toLowerCase()}</a>
 <div class="detail-head"><div> <div class="flag">${icon("star")} ${esc(p.category || labels[group])}</div><h1>${esc(p.title)}</h1><p>${esc(p.description)}</p>${info(p)}
 <div class="actions">${p.video ? watch(p) : ""}${bookmark(p, false)}<button class="round" aria-label="Print" title="Print" data-do="print">${icon("print")}</button><button class="round" aria-label="Copy link" title="Copy link" data-do="copy">${icon("share")}</button></div>
 </div>${p.kind === "photo" ? `<button class="enlarge" data-picture="${esc(p.id)}" aria-label="Enlarge photo">${image(p, false)}<span>${icon("search")}</span></button>` : image(p, false)}</div>
 ${
   p.kind === "recipe"
     ? `<div class="method"><section><h2>Ingredients</h2>${p.ingredients.map((item) => `<label><input type="checkbox"><span>${esc(item)}</span></label>`).join("")}</section>
 <section><h2>Directions</h2><ol>${p.steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>${p.body ? `<aside><strong>Kitchen note</strong>${paragraphs(p.body)}</aside>` : ""}</section></div>`
     : `<section class="prose">${paragraphs(p.body)}${p.credit ? `<small>${esc(p.credit)}</small>` : ""}</section>`
 }
 </article>`;
  if (p.kind === "video" && p.video) player(p);
}
function openDialog(html, name) {
  modal.className = name;
  modal.innerHTML =
    `<button class="round exit" aria-label="Close" data-do="close">${icon("close")}</button>` + html;
  if (!modal.open) modal.showModal();
}
function player(p) {
  const v = mediaUrl(p.video, "video");
  if (!v) return message("This video is unavailable.");
  const captions = /^media\/[a-zA-Z0-9_-]+\.vtt$/.test(p.captions || "")
    ? `<track src="${p.captions}" kind="captions" srclang="en" label="English">`
    : "";
  const content = v.embed
    ? `<iframe src="${esc(v.embed)}" title="${esc(p.title)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`
    : `<video src="${esc(v.file)}" poster="${photo(p)}" controls autoplay playsinline>${captions}</video>`;
  openDialog(
    `<div class="screen">${content}</div><div class="player-row"><h3>${esc(p.title)}</h3>${p.kind === "recipe" ? `<a data-do="close" class="more" href="${link(p)}">View recipe ${icon("right")}</a>` : ""}</div>`,
    "player",
  );
  modal.setAttribute("aria-label", p.title);
  modal
    .querySelector("video")
    ?.addEventListener("error", () => message("Unable to play this video. Try again later."));
}
function search() {
  openDialog(
    `<h2>Search the deli</h2><label class="search-field">${icon("search")}<input id="query" type="search" placeholder="Search dishes, ingredients and notes" aria-label="Search dishes, ingredients and notes"></label><div id="results"></div>`,
    "search",
  );
  modal.setAttribute("aria-label", "Search Dilly Deli");
  const input = $("#query");
  function update() {
    const words = input.value.trim().toLowerCase().split(/\s+/);
    const matches = posts.filter((p) =>
      words.every((w) =>
        [p.title, p.category, p.description, p.body, ...(p.ingredients || [])]
          .join(" ")
          .toLowerCase()
          .includes(w),
      ),
    );
    $("#results").innerHTML =
      matches
        .map(
          (p) =>
            `<a href="${link(p)}" data-do="close">${image(p)}<span>${esc(p.title)}</span>${icon("right")}</a>`,
        )
        .join("") || "<p>No matches. Try another ingredient.</p>";
  }
  input.oninput = update;
  input.onkeydown = (e) => {
    if (e.key === "Enter") $("#results a")?.click();
  };
  update();
  input.focus();
}
function render() {
  modal.close();
  toggleMenu();
  const [page, id] = location.hash.slice(1).split("/");
  route = Object.hasOwn(labels, page) || page === "post" ? page : "home";
  document.title = (labels[route] || "Dilly Deli") + " | Dilly Deli";
  if (route === "home") document.title = "Dilly Deli | Recipes & cooking videos";
  filter = "";
  $("#top")
    .querySelectorAll("a")
    .forEach((a) => {
      if (a.hash === "#" + route) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  document.body.classList.toggle("cinematic", route === "home" && features.length > 0);
  stopEffects();
  if (route === "home") {
    home();
    stopEffects = atmosphere();
  } else if (route === "order") stopEffects = counter(main, message);
  else if (route === "post") detail(post(id));
  else if (route === "about") main.innerHTML = about(true);
  else collection();
  window.scrollTo(0, 0);
}
async function copy() {
  try {
    await navigator.clipboard.writeText(location.href);
    message("Link copied");
  } catch {
    window.prompt("Copy this link", location.href);
  }
}
function save(id) {
  const added = !saved.has(id);
  if (added) saved.add(id);
  else saved.delete(id);
  try {
    localStorage.setItem(storage, JSON.stringify([...saved]));
    message(added ? "Saved on this device" : "Removed from saved");
  } catch {
    message("Saved changes will last for this tab only");
  }
  if (route === "saved") {
    filter = "";
    collection();
    return;
  }
  document.querySelectorAll("[data-save]").forEach((btn) => {
    if (btn.dataset.save === id) btn.outerHTML = bookmark(post(id), btn.classList.contains("round"));
  });
}
function turn(step) {
  stopEffects();
  slide = (slide + features.length + step) % features.length;
  const hero = $(".hero");
  const previous = hero.querySelector(".hero-img");
  const keyboard = document.activeElement.matches("[data-step]");
  hero.innerHTML = feature();
  if (keyboard) hero.querySelector('[data-step="' + step + '"]').focus({ preventScroll: true });
  stopEffects = atmosphere();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    previous.classList.add("previous");
    hero.append(previous);
    previous.addEventListener("animationend", (e) => {
      if (e.target === previous) previous.remove();
    });
    setTimeout(() => previous.remove(), 1400);
  }
}
document.addEventListener("click", (e) => {
  const el = e.target.closest("button,a");
  if (!e.target.closest("#top")) toggleMenu();
  if (!el) return;
  const d = el.dataset;
  if (el.hash) toggleMenu();
  if (d.step) turn(+d.step);
  if (d.save) save(d.save);
  if (d.video) player(post(d.video));
  if (d.picture) {
    const p = post(d.picture);
    openDialog(`<img src="${photo(p)}" alt="${esc(p.description)}">`, "picture");
    modal.setAttribute("aria-label", p.title);
  }
  if ("cat" in d) {
    filter = d.cat;
    collection();
  }
  if (d.do === "intro") intro(true);
  if (d.do === "print") window.print();
  if (d.do === "copy") copy();
  if (d.do === "menu") toggleMenu(!$("#nav").classList.contains("open"));
  if (d.do === "search") {
    toggleMenu();
    search();
  }
  if (d.do === "close") modal.close();
});
modal.onclose = () => {
  if (!modal.open) modal.replaceChildren();
};
modal.onclick = (e) => {
  const r = modal.getBoundingClientRect();
  if (
    e.target === modal &&
    (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
  )
    modal.close();
};
document.addEventListener("keydown", (e) => {
  if ($("#opening")) return;
  if (e.key === "Escape") toggleMenu();
  if (e.key === "/" && !modal.open) {
    e.preventDefault();
    search();
  }
});
document.addEventListener(
  "error",
  (e) => {
    const img = e.target;
    if (img instanceof HTMLImageElement && !img.src.endsWith("/media/dilly-deli.webp"))
      img.src = "media/dilly-deli.webp";
  },
  true,
);
head();
intro();
try {
  const local = async () => {
    const res = await fetch("posts.json?v=1");
    if (!res.ok) throw Error("Catalog unavailable");
    return res.json();
  };
  posts = connected ? await api("posts").catch(local) : await local();
  features = posts.filter((p) => p.featured);
  if (!features.length) features = posts.slice(0, 3);
  render();
  window.addEventListener("hashchange", render);
} catch (error) {
  console.error(error);
  main.innerHTML = '<p class="wrap loading">The menu could not load. <a href="">Try again</a></p>';
}
