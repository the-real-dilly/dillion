import { esc, brand, mediaUrl } from "../icons.js?v=1";
import { publish } from "./publish.js?v=1";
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
      e.target.src = "../media/dilly-deli.webp";
  },
  true,
);
const draftKey = () => "dilly-deli.editor." + (current?.id || "new");
function retrieve(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
function forget() {
  try {
    localStorage.removeItem(draftKey());
  } catch {}
  $("draft").textContent = "";
}
const msg = (value) => ($("feedback").textContent = value);
function read() {
  const value = { featured: $("featured").checked };
  fields.forEach((id) => (value[id] = $(id).value.trim()));
  return value;
}
function draft() {
  try {
    localStorage.setItem(
      draftKey(),
      JSON.stringify({
        edits: read(),
        original: current,
        files: !!($("photo").files.length || $("movie").files.length),
      }),
    );
    $("draft").textContent = "Text draft saved on this device";
  } catch {
    $("draft").textContent = "Draft storage unavailable";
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
          `<button type="button" aria-current="${p.id === current?.id}" data-i="${i}"><img loading="lazy" alt="" src="${esc(asset(p.image, "image") || "../media/dilly-deli.webp")}">${esc(p.title)}</button>`,
      )
      .join("") || "Add your first post.";
}
function fill(data) {
  form.reset();
  for (let id of fields) {
    const val = data[id] ?? (id === "kind" ? "recipe" : "");
    $(id).value = Array.isArray(val) ? val.join("\n") : val;
  }
  $("featured").checked = !!data.featured;
  kind();
}
function select(p = null, top = false) {
  if (
    ($("photo").files.length || $("movie").files.length) &&
    !confirm("Switch posts? Text drafts are saved on this device. You will need to choose the files again.")
  )
    return;
  current = p;
  msg("");
  $("draft").textContent = "";
  $("heading").textContent = p ? "Edit post" : "New post";
  $("remove").hidden = !p;
  $("publish").textContent = p ? "Publish changes" : "Publish";
  fill(p || {});
  const stored = retrieve(draftKey());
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
}
function asset(value, type) {
  const path = mediaUrl(value, type)?.file;
  return path?.startsWith("media/") ? "../" + path : path;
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
    ["video", "movie", 24, ["mp4", "webm", "m4v"]],
  ]) {
    const file = $(field).files[0];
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
      "../media/dilly-deli.webp";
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
      : "“" + task.entry.title + "” and any new uploads will be public.";
    $("commit").textContent = remove ? "Remove from site" : "Publish now";
    $("key").value = "";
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
  $("key").value = "";
  task = null;
};
$("approve").onsubmit = async (e) => {
  e.preventDefault();
  if (busy) return;
  const token = $("key").value.trim();
  $("key").value = "";
  if (!token.startsWith("github_pat_")) {
    $("progress").textContent = "Use a fine-grained GitHub token scoped to this repository.";
    return;
  }
  busy = true;
  $("commit").disabled = $("cancel").disabled = $("key").disabled = true;
  try {
    const { list: latest, sha } = await publish({
      ...task,
      token,
      report: (s) => ($("progress").textContent = s),
    });
    list = latest;
    const changed = task.entry;
    forget();
    form.reset();
    dialog.close();
    select(changed);
    $("feedback").innerHTML =
      `Saved to GitHub. The public menu updates when <a href="https://github.com/the-real-dilly/dillion/actions/workflows/pages.yml" target="_blank" rel="noopener noreferrer">deployment finishes</a>. <a target="_blank" rel="noopener noreferrer" href="https://github.com/the-real-dilly/dillion/commit/${esc(sha)}">View commit</a>`;
    $("feedback").scrollIntoView({ block: "center" });
  } catch (e) {
    $("progress").textContent =
      e instanceof TypeError
        ? "Connection interrupted. Check GitHub for a new commit before trying again."
        : e.message;
  } finally {
    busy = false;
    $("commit").disabled = $("cancel").disabled = $("key").disabled = false;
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
  msg("");
  if (e.target.id === "photo" && e.target.files.length) $("image").value = "";
  if (e.target.id === "movie" && e.target.files.length) $("video").value = "";
  if (e.target.id === "video") $("movie").value = "";
  if (e.target.id === "image") $("photo").value = "";
  draft();
};
try {
  const res = await fetch("../posts.json?v=1", { cache: "no-store" });
  if (!res.ok) throw Error("Catalog unavailable");
  list = await res.json();
  $("composer").hidden = false;
  select();
} catch (e) {
  $("list").innerHTML = 'Unable to load posts. <a href="./">Reload the editor</a>';
  $("new").disabled = true;
}
