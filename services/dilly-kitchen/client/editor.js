import { esc, brand, mediaUrl } from "/icons.js";
import { request, publish, attach, admin } from "/admin.js";
admin();
const $ = (id) => document.getElementById(id);
const form = $("edit"),
  dialog = $("confirm"),
  preview = $("review");
const fields = [
  "kind",
  "title",
  "category",
  "description",
  "time",
  "serves",
  "image",
  "video",
  "ingredients",
  "steps",
  "body",
];
let list = [],
  current = null,
  busy = false,
  task,
  previews = [];
document.querySelector(".brand").innerHTML = brand;
document.addEventListener(
  "error",
  (e) => {
    if (e.target instanceof HTMLImageElement && !e.target.src.endsWith("/media/dilly-deli.webp"))
      e.target.src = "/media/dilly-deli.webp";
  },
  true,
);
const draftKey = () => current?.id || "new";
let drafts = {},
  revision,
  queue = Promise.resolve(),
  files = {},
  sampleUrls = [];
function store(id, draft) {
  drafts[id] = draft;
  queue = queue
    .then(() => request("/admin/drafts", { id, draft }))
    .then(() => {
      if (draft && id === draftKey() && drafts[id] === draft) $("draft").textContent = "Text draft saved";
    })
    .catch(() => {
      $("draft").textContent = "Draft not saved. Check your connection.";
    });
}
function forget() {
  if (saveTimer?.post === draftKey()) {
    clearTimeout(saveTimer.timer);
    saveTimer = null;
  }
  store(draftKey(), null);
  $("draft").textContent = "";
}
const msg = (value) => ($("feedback").textContent = value);
function read() {
  const value = { featured: $("featured").checked };
  fields.forEach((id) => (value[id] = $(id).value.trim()));
  return value;
}
let saveTimer;
function draft() {
  if (saveTimer) {
    clearTimeout(saveTimer.timer);
    if (saveTimer.post !== draftKey()) store(saveTimer.post, drafts[saveTimer.post]);
  }
  const id = draftKey();
  const data = { edits: read(), original: current, files: !!(files.photo || files.movie) };
  drafts[id] = data;
  $("draft").textContent = "Saving draft…";
  saveTimer = {
    post: id,
    timer: setTimeout(() => {
      saveTimer = null;
      store(id, data);
    }, 300),
  };
}
function sample() {
  sampleUrls.forEach((url) => URL.revokeObjectURL(url));
  sampleUrls = [];
  $("sample").replaceChildren();
  for (const key of ["photo", "movie"]) {
    if (!files[key]) continue;
    const el = document.createElement(key === "movie" ? "video" : "img");
    const url = URL.createObjectURL(files[key]);
    sampleUrls.push(url);
    el.src = url;
    el.controls = el.playsInline = true;
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "more";
    clear.textContent = "Remove " + (key === "movie" ? "video" : "photo");
    clear.onclick = () => {
      delete files[key];
      $(key).value = "";
      sample();
      draft();
    };
    $("sample").append(el, clear);
  }
}
function kind() {
  const recipe = $("kind").value === "recipe";
  $("recipe").hidden = !recipe;
  for (let id of ["ingredients", "steps", "time", "serves"]) $(id).required = recipe;
  $("body-label").textContent = recipe
    ? "Kitchen note"
    : $("kind").value === "note"
      ? "Note"
      : "Video notes";
  $("body").required = $("kind").value === "note";
}
function display() {
  $("categories").innerHTML = [...new Set(list.map((p) => p.category).filter(Boolean))]
    .map((c) => `<option value="${esc(c)}"></option>`)
    .join("");
  $("list").innerHTML =
    list
      .map(
        (p, i) =>
          `<button type="button" aria-current="${p.id === current?.id}" data-i="${i}"><img loading="lazy" alt="" src="${esc(asset(p.image, "image") || "/media/dilly-deli.webp")}">${esc(p.title)}</button>`,
      )
      .join("") || "Add your first post.";
}
function fill(data) {
  form.reset();
  files = {};
  sample();
  for (let id of fields) {
    const val = data[id] ?? (id === "kind" ? "recipe" : "");
    $(id).value = Array.isArray(val) ? val.join("\n") : val;
  }
  $("featured").checked = !!data.featured;
  kind();
}
function select(p = null, top = false) {
  if (
    (files.photo || files.movie) &&
    !confirm("Switch posts? Reattach your files when returning to this draft. ")
  )
    return false;
  current = p;
  msg("");
  $("draft").textContent = "";
  $("heading").textContent = p ? "Edit post" : "New post";
  $("remove").hidden = !p;
  $("publish").textContent = p ? "Publish changes" : "Publish";
  fill(p || {});
  const stored = drafts[draftKey()];
  if (stored) {
    const stale = JSON.stringify(stored.original) !== JSON.stringify(p);
    const restore = document.createElement("button");
    restore.type = "button";
    restore.textContent = "Restore draft";
    restore.onclick = () => {
      fill(stored.edits);
      if (stale) {
        current = stored.original;
        msg(
          "The published version has changed. Copy this draft, then reopen the latest post before editing.",
        );
      }
      $("draft").textContent = stored.files ? "Draft restored. Choose your files again." : "Draft restored";
    };
    const discard = document.createElement("button");
    discard.type = "button";
    discard.textContent = "Discard draft";
    discard.onclick = forget;
    $("draft").append(restore, " · ", discard);
  }
  display();
  if (top) $("composer").scrollIntoView({ block: "start" });
  return true;
}
function asset(value, type) {
  const path = mediaUrl(value, type)?.file;
  return path?.startsWith("media/") ? "https://dillion.dillonmay.com/dilly-deli/" + path : path;
}
function rows(value) {
  return value
    .split(/\n+/)
    .map((x) => x.trim())
    .filter(Boolean);
}
function prepare() {
  const input = read();
  const entry = {
    id: current?.id || crypto.randomUUID(),
    kind: input.kind,
    title: input.title,
    category: input.category,
    description: input.description,
    body: input.body,
    featured: input.featured,
  };
  if (!entry.title || !entry.description) throw Error("Enter a title and a short description.");
  if (entry.kind === "recipe") {
    Object.assign(entry, {
      ingredients: rows(input.ingredients),
      steps: rows(input.steps),
      time: input.time,
      serves: input.serves,
    });
    if (!entry.ingredients.length || !entry.steps.length || !entry.time || !entry.serves)
      throw Error("Enter ingredients, directions, time and servings.");
  }
  if (entry.kind === "note" && !entry.body) throw Error("Add the text of your kitchen note.");
  const uploads = [];
  for (const [type, field, limit, valid] of [
    ["image", "photo", 8, ["jpg", "jpeg", "png", "webp", "avif"]],
    ["video", "movie", 64, ["mp4", "webm", "m4v", "mov"]],
  ]) {
    const file = files[field];
    if (file) {
      const ext = file.name.split(".").at(-1).toLowerCase();
      if (!valid.includes(ext) || !file.size || file.size > limit * 1024 * 1024)
        throw Error("Choose a supported " + type + " file up to " + limit + " MB or enter a link.");
      entry[type] = "media/" + crypto.randomUUID() + "." + ext;
      uploads.push({ file, path: entry[type], type });
    } else if (input[type]) {
      const url = mediaUrl(input[type], type);
      if (!url)
        throw Error(
          type === "video"
            ? "Use a YouTube, Vimeo, MP4 or WebM HTTPS link."
            : "Use an HTTPS link for the photo.",
        );
      entry[type] = input[type];
    }
  }
  if (entry.kind === "photo" && !entry.image) throw Error("Choose a photo file or add an image link.");
  if (entry.image && entry.image === current?.image && current.credit) entry.credit = current.credit;
  if (entry.kind === "video" && !entry.video) throw Error("Choose a video file or add a video link.");
  if (entry.video && entry.video === current?.video && current.captions) entry.captions = current.captions;
  return { original: current, entry, uploads };
}
function view() {
  if (!form.reportValidity()) return;
  try {
    const { entry: p, uploads } = prepare();
    const media = {};
    uploads.forEach(({ type, file }) => {
      media[type] = URL.createObjectURL(file);
      previews.push(media[type]);
    });
    const photo =
      media.image ||
      asset(p.image, "image") ||
      mediaUrl(p.video, "video")?.poster ||
      "/media/dilly-deli.webp";
    const video = media.video || asset(p.video, "video");
    const lines = (arr) => arr.map((x) => `<li>${esc(x)}</li>`).join("");
    $("article").innerHTML =
      `<img src="${esc(photo)}" alt=""><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p>
  ${video ? `<video controls playsinline src="${esc(video)}"></video>` : p.video ? `<a rel="noopener noreferrer" target="_blank" href="${esc(p.video)}">Check video link</a>` : ""}
  ${p.kind === "recipe" ? `<b>${esc(p.time)} · Serves ${esc(p.serves)}</b><h3>Ingredients</h3><ul>${lines(p.ingredients)}</ul><h3>Directions</h3><ol>${lines(p.steps)}</ol>` : ""}
  ${rows(p.body)
    .map((s) => `<p>${esc(s)}</p>`)
    .join("")}`;
    preview.showModal();
  } catch (e) {
    msg(e.message);
  }
}
preview.querySelector(".exit").onclick = () => preview.close();
preview.onclose = () => {
  $("article").replaceChildren();
  previews.forEach((u) => URL.revokeObjectURL(u));
  previews = [];
};
function confirmPost(remove = false) {
  msg("");
  try {
    task = remove ? { original: current, entry: null, uploads: [] } : prepare();
    $("action").textContent = remove ? "Remove post?" : "Publish to Dilly Deli?";
    $("summary").textContent = remove
      ? "“" + current.title + "” will leave the public menu. Its media files will stay in the repository."
      : "“" + task.entry.title + "” and any new uploads will be visible when the catalog is public.";
    $("commit").textContent = remove ? "Remove from site" : "Publish now";

    $("progress").textContent = "";
    dialog.showModal();
  } catch (e) {
    msg(e.message);
  }
}
form.onsubmit = (e) => {
  e.preventDefault();
  confirmPost();
};
$("remove").onclick = () => confirmPost(true);
$("cancel").onclick = () => dialog.close();
dialog.oncancel = (e) => {
  if (busy) e.preventDefault();
};
dialog.onclose = () => {
  task = null;
};
$("approve").onsubmit = async (e) => {
  e.preventDefault();
  if (busy) return;
  busy = true;
  $("commit").disabled = $("cancel").disabled = true;
  try {
    const { value: latest, revision: newRev } = await publish({
      ...task,
      revision,
      report: (s) => ($("progress").textContent = s),
    });
    list = latest;
    revision = newRev;
    clearTimeout(saveTimer?.timer);
    saveTimer = null;
    const changed = task.entry;
    forget();
    form.reset();
    files = {};
    sample();
    dialog.close();
    select(changed);
    msg(changed ? "Post saved to the kitchen catalog." : "Post removed from the catalog.");
    $("feedback").scrollIntoView({ block: "center" });
  } catch (e) {
    $("progress").textContent =
      e instanceof TypeError
        ? "Connection interrupted. Refresh to check the catalog before trying again."
        : e.message;
  } finally {
    busy = false;
    $("commit").disabled = $("cancel").disabled = false;
  }
};
$("list").onclick = (e) => {
  const b = e.target.closest("button[data-i]");
  if (b) select(list[+b.dataset.i], true);
};
$("new").onclick = () => select(null, true);
$("preview").onclick = view;
$("kind").onchange = kind;
form.oninput = (e) => {
  if (e.target.type === "file") return;
  msg("");
  if (e.target.id === "video") {
    delete files.movie;
    $("movie").value = "";
    sample();
  }
  if (e.target.id === "image") {
    delete files.photo;
    $("photo").value = "";
    sample();
  }
  draft();
};
async function receive(input, quick) {
  const file = input.files[0];
  if (!file) return;
  input.value = "";
  const video = file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(file.name);
  if (quick && drafts.new && !confirm("Replace the existing new-post draft?")) return;
  $("upload-status").textContent = "Preparing your file…";
  $("posts").inert = true;
  try {
    const processed = await attach(file, video);
    if (quick) {
      if (!select(null, true)) return;
      $("kind").value = video ? "video" : "photo";
      kind();
      $("title").value =
        (video ? "Kitchen clip" : "From my kitchen") + " · " + new Date().toLocaleDateString();
      $("description").value = video
        ? "A new cooking clip from Dilly Deli."
        : "Fresh from the Dilly Deli kitchen.";
    }
    files[video ? "movie" : "photo"] = processed;
    $(video ? "video" : "image").value = "";
    sample();
    draft();
    msg("");
  } catch (e) {
    msg(e.message);
    $("upload-status").textContent = e.message;
    return;
  } finally {
    $("posts").inert = false;
    if ($("upload-status").textContent === "Preparing your file…") $("upload-status").textContent = "";
  }
}
for (const el of document.querySelectorAll("[data-file]")) {
  const input = $(el.dataset.file);
  el.onclick = () => input.click();
  input.onchange = () => receive(input, true);
}
for (const k of ["photo", "movie"]) $(k).onchange = () => receive($(k), false);
try {
  const catalog = await request("/admin/catalog");
  revision = catalog.revision;
  list = catalog.value;
  drafts = await request("/admin/drafts");
  $("composer").hidden = false;
  select();
} catch (e) {
  $("list").textContent = e.message;
  $("new").disabled = true;
}
