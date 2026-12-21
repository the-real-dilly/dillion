import { esc } from "/icons.js";
import { next, states, money, ingredients, slotLabel, defaults } from "/menu.js";
const $ = (id) => document.getElementById(id);
export async function request(path, data) {
  const file = data instanceof Blob;
  const response = await fetch(path, {
    method: data ? "POST" : "GET",
    cache: "no-store",
    redirect: "error",
    ...(data
      ? {
          headers: { "Content-Type": file ? data.type : "application/json" },
          body: file ? data : JSON.stringify(data),
        }
      : {}),
  });
  if (response.status === 401 || response.status === 403) {
    location.replace("/");
    throw Error("Sign in again.");
  }
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Unable to save.");
  return result;
}
export async function publish({ original, entry, uploads, report, revision }) {
  const post = entry ? { ...entry } : null;
  for (const { type, file } of uploads) {
    report("Uploading " + type + "…");
    post[type] = (await request("/admin/upload", file)).url;
  }
  report("Saving your post…");
  const out = await request("/admin/publish", {
    id: (original || entry).id,
    edit: !!original,
    entry: post,
    revision,
  });
  if (entry) Object.assign(entry, post);
  return out;
}
export async function attach(file, video) {
  if (video) {
    const ext = file.name.split(".").at(-1).toLowerCase();
    const type = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", m4v: "video/x-m4v" }[ext];
    if (!type || !file.size || file.size > 64 * 1048576)
      throw Error("Choose an MP4, MOV, M4V or WebM up to 64 MB, or paste a link.");
    return new File([file], "clip." + ext, { type });
  }
  const link = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = link;
    await img.decode();
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) throw Error();
    return new File([blob], "cover.jpg", { type: "image/jpeg" });
  } catch {
    throw Error("This browser could not read that photo. Choose a JPEG or PNG.");
  } finally {
    URL.revokeObjectURL(link);
  }
}

export async function admin() {
  // Clear the private screen on session expiry, even if this tab was left in the background.
  const expiry = Number(document.body.dataset.expiry);
  setTimeout(() => location.replace("/"), Math.max(1, expiry - Date.now()));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() >= expiry) location.replace("/");
  });
  let orders = [],
    revision,
    refreshing = false;
  const form = $("settings");
  function show() {
    const filter = $("filter").value;
    const visible = orders.filter(
      (o) =>
        filter === "all" ||
        filter === o.status ||
        (filter === "active" && next[o.status]) ||
        (filter === "past" && !next[o.status]),
    );
    $("count").textContent = orders.filter((o) => o.status === "new").length || "";
    $("tickets").innerHTML =
      visible
        .map(
          (o) => `<article>
      <div class="ticket"><strong>#${esc(o.ticket)} · ${esc(states[o.status])}</strong><b>${esc(slotLabel(o.pickup))}</b></div>
      <h3>${esc(o.name)} · ${money(o.total)}</h3><a href="tel:${o.phone.replace(/[^\d+]/g, "")}">${esc(o.phone)}</a>
      <p>${esc(o.address)}</p>
      ${o.items.map((s) => `<p><b>${s.qty} ×</b> ${esc(ingredients(s))}</p>`).join("")}
      ${o.note ? `<blockquote>${esc(o.note)}</blockquote>` : ""}
      ${next[o.status] ? `<div class="quick"><button class="btn red" data-id="${o.ticket}" data-after="${next[o.status]}">${{ new: "Accept", accepted: "Start prep", making: "Mark ready", ready: "Mark picked up" }[o.status]}</button><button class="more" data-id="${o.ticket}" data-after="cancelled">Cancel order</button></div>` : ""}
      </article>`,
        )
        .join("") || "<p>No matching orders.</p>";
  }
  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
      orders = await request("/admin/orders");
      show();
      $("sync").textContent = "Updated " + new Date().toLocaleTimeString();
    } catch (e) {
      $("sync").textContent = e.message;
    } finally {
      refreshing = false;
    }
  }
  $("tickets").onclick = async (e) => {
    const el = e.target.closest("[data-id]");
    if (!el) return;
    const { id: ticket, after } = el.dataset;
    if (after === "cancelled" && !confirm("Cancel order #" + ticket + "?")) return;
    el.disabled = true;
    try {
      const before = orders.find((o) => o.ticket === ticket).status;
      await request("/admin/status", { ticket, before, after });
      await refresh();
    } catch (err) {
      $("sync").textContent = err.message;
      el.disabled = false;
    }
  };
  $("lock").onclick = async () => {
    try {
      await request("/logout", {});
    } finally {
      location.replace("/");
    }
  };
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });
  const tabs = document.querySelectorAll("[data-tab]");
  for (const b of tabs)
    b.onclick = () => {
      for (const t of tabs) {
        $(t.dataset.tab).hidden = t !== b;
        t.setAttribute("aria-pressed", t === b);
      }
      if (b.dataset.tab === "orders") refresh();
    };
  $("refresh").onclick = refresh;
  $("filter").onchange = show;
  refresh();
  setInterval(() => {
    if (!document.hidden && !$("orders").hidden) refresh();
  }, 20000);
  const prices = ["half", "whole", "extra"];
  try {
    const info = await request("/admin/menu");
    revision = info.revision;
    for (const [k, v] of Object.entries(info.value)) {
      const field = form.elements.namedItem(k);
      if (k === "open") field.checked = v;
      else field.value = prices.includes(k) ? (v / 100).toFixed(2) : v;
    }
  } catch (e) {
    $("notice").textContent = e.message;
    form.inert = true;
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (form.elements.open.checked && !confirm("Open pickup for this menu, location and time?")) return;
    const value = {};
    for (const k of Object.keys(defaults)) {
      const field = form.elements.namedItem(k);
      value[k] =
        k === "open"
          ? field.checked
          : prices.includes(k)
            ? Math.round(100 * field.value)
            : k === "capacity"
              ? +field.value
              : field.value;
    }
    form.inert = true;
    try {
      revision = (await request("/admin/menu", { revision, value })).revision;
      $("notice").textContent = value.open ? "Pickup window saved." : "Ordering is closed.";
    } catch (err) {
      $("notice").textContent = err.message;
    } finally {
      form.inert = false;
    }
  };
}
