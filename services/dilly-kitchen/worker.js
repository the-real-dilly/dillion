import * as OTPAuth from "otpauth";
import qrcode from "qrcode-generator";
import { cost, defaults, next, normalize, slots } from "./shared/menu.js";
import { mediaUrl } from "./shared/icons.js";
import starter from "./shared/posts.json";
import assets from "kitchen:assets";

const publicSite = "https://dillion.dillonmay.com";
const json = (value, status = 200, headers = {}) => Response.json(value, { status, headers });
function check(value, message = "Invalid request.", status = 400) {
  if (!value) throw Object.assign(Error(message), { status });
}
const query = (db, sql, ...params) => db.prepare(sql).bind(...params);
const one = (db, sql, ...params) => query(db, sql, ...params).first();
async function body(req, limit = 64000) {
  check(req.headers.get("content-type")?.split(";")[0] === "application/json", "Expected JSON.", 415);
  check(Number(req.headers.get("content-length")) <= limit, "Request too large.", 413);
  const raw = await req.text();
  check(raw.length <= limit, "Request too large.", 413);
  try {
    return JSON.parse(raw);
  } catch {
    check(false);
  }
}
async function digest(s) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return btoa(String.fromCharCode(...new Uint8Array(hash)));
}
async function rate(db, key, limit, seconds) {
  const now = Date.now();
  await query(db, "DELETE FROM throttle WHERE expires < ?", now).run();
  const count = await one(
    db,
    "INSERT INTO throttle VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=attempts+1 RETURNING attempts",
    key,
    now + seconds * 1000,
  );
  check(count.attempts <= limit, "Too many attempts. Please try again later.", 429);
}
async function record(db, name, fallback) {
  const row = await one(db, "SELECT value,revision FROM records WHERE name=?", name);
  return row ? { value: JSON.parse(row.value), revision: row.revision } : { value: fallback, revision: 0 };
}
async function save(db, name, value, revision) {
  check(Number.isInteger(revision));
  const data = JSON.stringify(value);
  check(data.length < 1200000, "Storage limit reached.");
  const { meta } = await (
    revision === 0
      ? query(db, "INSERT OR IGNORE INTO records VALUES(?,?,1)", name, data)
      : query(
          db,
          "UPDATE records SET value=?,revision=revision+1 WHERE name=? AND revision=?",
          data,
          name,
          revision,
        )
  ).run();
  check(meta.changes === 1, "Another device made a change. Reload before trying again.", 409);
  return json({ value, revision: revision + 1 });
}
const text = (v, n, required = false) => {
  check(
    typeof v === "string" && v.length <= n && (!required || v.trim().length),
    "Check the required fields and lengths.",
  );
  return v.trim();
};
function settings(data) {
  const value = Object.fromEntries(Object.keys(defaults).map((k) => [k, data[k]]));
  check(typeof value.open === "boolean");
  for (const k of ["half", "whole", "extra", "capacity"])
    check(
      Number.isInteger(value[k]) &&
        value[k] >= (k === "extra" ? 0 : 1) &&
        value[k] <= (k === "capacity" ? 50 : 99999),
      "Check prices and capacity.",
    );
  value.address = text(value.address, 180, value.open);
  check(
    /^\d{2}:\d{2}$/.test(value.from) &&
      /^\d{2}:\d{2}$/.test(value.to) &&
      (!value.day || /^\d{4}-\d\d-\d\d$/.test(value.day)),
  );
  if (value.open)
    check(
      value.from >= "06:00" && value.to <= "23:59" && slots(value).length,
      "Set a future pickup window between 6 am and midnight ET, with 30 minutes of lead time.",
    );
  return value;
}
async function menu(db) {
  const { value, revision } = await record(db, "menu", defaults);
  const full = await query(
    db,
    "SELECT pickup FROM orders WHERE status!='cancelled' GROUP BY pickup HAVING COUNT(*)>=?",
    value.capacity,
  ).all();
  const available = slots(value).filter((slot) => !full.results.some((s) => s.pickup === slot));
  return { ...value, address: value.open ? value.address : "", slots: available, revision };
}
const receipt = (row) => ({ ticket: row.ticket, status: row.status, pickup: row.pickup, total: row.total });
async function place(req, db) {
  const data = await body(req, 12000);
  check(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.id));
  const id = await digest(data.id);
  const previous = await one(db, "SELECT * FROM orders WHERE id=?", id);
  if (previous) return json(receipt(previous));
  await rate(db, "order:" + (await digest(req.headers.get("cf-connecting-ip") || "shared")), 10, 600);
  const m = await menu(db);
  check(
    m.open && m.slots.includes(data.pickup) && m.revision === data.revision,
    "Pickup availability changed. Refresh the menu and choose a time.",
    409,
  );
  check(Array.isArray(data.items) && data.items.length > 0 && data.items.length <= 8);
  let items;
  try {
    items = data.items.map(normalize);
  } catch {
    check(false, "Check your sub selections.");
  }
  check(items.reduce((v, s) => v + s.qty, 0) <= 8, "Maximum 8 subs per order.");
  const total = items.reduce((v, s) => v + cost(s, m), 0);
  check(total === data.total, "Prices changed. Review your bag again.", 409);
  const details = {
    items,
    name: text(data.name, 70, true),
    phone: text(data.phone, 24, true),
    note: text(data.note, 240),
    address: m.address,
  };
  check(
    /^[+() .0-9-]+$/.test(details.phone) && /^\d{10,15}$/.test(details.phone.replace(/\D/g, "")),
    "Enter a valid phone number.",
  );
  const ticket = crypto.randomUUID().slice(0, 8).toUpperCase();
  const row = await one(
    db,
    `INSERT OR IGNORE INTO orders SELECT ?,?,?,?,'new',?,?
   WHERE (SELECT COUNT(*) FROM orders WHERE pickup=? AND status!='cancelled')<?
   AND (SELECT revision FROM records WHERE name='menu')=? RETURNING *`,
    id,
    ticket,
    Date.now(),
    data.pickup,
    JSON.stringify(details),
    total,
    data.pickup,
    m.capacity,
    m.revision,
  );
  const result = row || (await one(db, "SELECT * FROM orders WHERE id=?", id));
  check(result, "That slot filled or the menu changed. Refresh and try again.", 409);
  return json(receipt(result), 201);
}

function asset(path) {
  const a = assets[path];
  check(a, "Page missing.", 404);
  return new Response(a.base64 ? Uint8Array.from(atob(a.content), (c) => c.charCodeAt(0)) : a.content, {
    headers: { "Content-Type": a.type },
  });
}
async function auth(req, env, url) {
  const db = env.DB,
    path = url.pathname;
  const owner = env.KITCHEN_OWNER_EMAIL;
  const subject = req.headers.get("oai-authenticated-user-id");
  const email = req.headers.get("oai-authenticated-user-email")?.toLowerCase();
  if (!subject && req.method === "GET" && ["/", "/kitchen/"].includes(path)) return asset("/login.html");
  check(
    owner && subject && email === owner.toLowerCase(),
    "Only the Dilly Deli owner can open this kitchen.",
    403,
  );
  if (req.method === "POST")
    check(req.headers.get("origin") === url.origin, "Invalid request origin.", 403);
  let user = await one(db, "SELECT * FROM kitchen WHERE id=1");
  if (!user) {
    const key = new OTPAuth.Secret({ size: 20 }).base32;
    await query(db, "INSERT OR IGNORE INTO kitchen (id,subject,secret) VALUES(1,?,?)", subject, key).run();
    user = await one(db, "SELECT * FROM kitchen WHERE id=1");
  }
  check(subject === user.subject, "Owner account required.", 403);
  const otp = new OTPAuth.TOTP({ issuer: "Dilly Deli", label: "Kitchen", secret: user.secret });
  const cookie = "__Host-kitchen";
  const token = req.headers.get("cookie")?.match(/(?:^|;\s*)__Host-kitchen=([\w-]+)/)?.[1];
  const valid = token && user.expires > Date.now() && user.session === (await digest(token));
  if (path === "/enroll" && req.method === "GET") {
    if (user.last_step !== -1) return json({});
    const qr = qrcode(0, "M");
    qr.addData(otp.toString());
    qr.make();
    return json({ key: user.secret, qr: qr.createDataURL(5) });
  }
  if (path === "/verify" && req.method === "POST") {
    await rate(db, "verify", 8, 180);
    const { code } = await body(req, 250);
    check(/^\d{6}$/.test(code), "Enter the six-digit code.");
    const now = Date.now(),
      delta = otp.validate({ token: code, window: 1, timestamp: now });
    check(delta !== null, "Invalid code. Check the time on your phone.", 401);
    const step = Math.floor(now / 30000) + delta;
    const session = crypto.randomUUID();
    const update = await query(
      db,
      "UPDATE kitchen SET last_step=?,session=?,expires=? WHERE id=1 AND last_step<?",
      step,
      await digest(session),
      now + 1800000,
      step,
    ).run();
    check(update.meta.changes, "Use a fresh authenticator code.", 401);
    return json({ ok: true }, 200, {
      "Set-Cookie": cookie + "=" + session + "; Secure; HttpOnly; Path=/; SameSite=Strict; Max-Age=1800",
    });
  }
  if (path === "/" || path === "/kitchen/") {
    if (!valid) return asset("/login.html");
    const page = asset("/editor.html");
    return new Response(
      (await page.text()).replace("<body>", '<body data-expiry="' + user.expires + '">'),
      { headers: page.headers },
    );
  }
  check(valid, "Session ended. Sign in again.", 401);
  if (req.method === "GET") {
    if (path === "/admin/orders") {
      await query(
        db,
        "DELETE FROM orders WHERE created < ? AND status IN ('picked','cancelled')",
        Date.now() - 30 * 86400000,
      ).run();
      const { results } = await query(
        db,
        "SELECT * FROM orders ORDER BY status IN ('picked','cancelled'),pickup,created DESC LIMIT 500",
      ).all();
      return json(results.map((r) => ({ ...receipt(r), ...JSON.parse(r.details), created: r.created })));
    }
    if (path === "/admin/menu") return json(await record(db, "menu", defaults));
    if (path === "/admin/catalog") return json(await record(db, "catalog", starter));
    if (path === "/admin/drafts") return json((await record(db, "drafts", {})).value);
    return asset(path);
  }
  check(req.method === "POST");
  if (path === "/logout") {
    await query(
      db,
      "UPDATE kitchen SET session=NULL,expires=0 WHERE id=1 AND session=?",
      user.session,
    ).run();
    return json({}, 200, {
      "Set-Cookie": cookie + "=; Secure; HttpOnly; Path=/; SameSite=Strict; Max-Age=0",
    });
  }
  if (path === "/admin/upload") {
    const formats = {
      "image/jpeg": "jpg",
      "image/webp": "webp",
      "image/png": "png",
      "image/avif": "avif",
      "video/mp4": "mp4",
      "video/webm": "webm",
      "video/x-m4v": "m4v",
      "video/quicktime": "mov",
    };
    const type = req.headers.get("content-type"),
      len = Number(req.headers.get("content-length"));
    check(
      Object.hasOwn(formats, type) && len > 0 && len <= (type.startsWith("image") ? 8 : 64) * 1048576,
      "Check the file size and format.",
    );
    const name = crypto.randomUUID() + "." + formats[type];
    await env.BUCKET.put(name, req.body, { httpMetadata: { contentType: type } });
    return json({ url: url.origin + "/uploads/" + name });
  }
  const data = await body(req, 200000);
  if (path === "/admin/menu") return save(db, "menu", settings(data.value), data.revision);
  if (path === "/admin/status") {
    check(
      Object.hasOwn(next, data.before) && (next[data.before] === data.after || data.after === "cancelled"),
      "Invalid order status.",
    );
    const result = await query(
      db,
      "UPDATE orders SET status=? WHERE ticket=? AND status=?",
      data.after,
      data.ticket,
      data.before,
    ).run();
    check(result.meta.changes, "Order changed. Refresh and try again.", 409);
    return json({ ok: true });
  }
  if (path === "/admin/drafts") {
    const { value, revision } = await record(db, "drafts", {});
    check(/^[a-z0-9-]{1,100}$/.test(data.id));
    if (data.draft) value[data.id] = data.draft;
    else delete value[data.id];
    return save(db, "drafts", value, revision);
  }
  if (path === "/admin/publish") {
    const { value: list, revision } = await record(db, "catalog", starter);
    const { entry, id } = data;
    const index = list.findIndex((p) => p.id === id);
    check(
      revision === data.revision && (!data.edit ? index < 0 : index >= 0),
      "Catalog changed. Refresh the editor and compare the latest post.",
      409,
    );
    if (entry) {
      check(
        entry.id === id &&
          /^[a-z0-9-]{1,100}$/.test(id) &&
          ["recipe", "note", "photo", "video"].includes(entry.kind),
      );
      text(entry.title, 75, true);
      text(entry.description, 185, true);
      if (entry.image || entry.kind === "photo") check(mediaUrl(entry.image, "image"));
      if (entry.video || entry.kind === "video") check(mediaUrl(entry.video, "video"));
      if (entry.kind === "recipe")
        for (const k of ["ingredients", "steps"])
          check(Array.isArray(entry[k]) && entry[k].length && entry[k].every((v) => typeof v === "string"));
    } else check(index >= 0);
    const first = index < 0 || (!list[index].featured && entry?.featured);
    if (index >= 0) list.splice(index, 1);
    if (entry) list.splice(first ? 0 : index, 0, entry);
    return save(db, "catalog", list, revision);
  }
  check(false, "Missing route.", 404);
}

async function handle(req, env, url) {
  const { pathname: path } = url,
    db = env.DB;
  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  if (req.method === "GET") {
    if (path === "/api/posts") return json((await record(db, "catalog", starter)).value);
    if (path === "/api/menu") return json(await menu(db));
    if (/^\/uploads\/[a-f0-9-]{36}\.[a-z0-9]+$/.test(path)) {
      const file = await env.BUCKET.get(path.slice(9), { range: req.headers });
      check(file, "Missing upload.", 404);
      const h = new Headers({ "Accept-Ranges": "bytes", "Cache-Control": "public,max-age=86400" });
      file.writeHttpMetadata(h);
      h.set("Content-Length", String(file.range?.length ?? file.size));
      if (file.range)
        h.set(
          "Content-Range",
          `bytes ${file.range.offset}-${file.range.offset + file.range.length - 1}/${file.size}`,
        );
      return new Response(file.body, { headers: h, status: file.range ? 206 : 200 });
    }
    if (
      [
        "/login.js",
        "/login.css",
        "/deli.css",
        "/fonts/dm.woff2",
        "/fonts/fraunces.woff2",
        "/media/dilly-deli.webp",
        "/media/melt.webp",
      ].includes(path)
    )
      return asset(path);
  }
  if (req.method === "POST" && path === "/api/orders") return place(req, db);
  if (req.method === "POST" && path === "/api/track") {
    const { id } = await body(req, 200);
    const row = await one(db, "SELECT * FROM orders WHERE id=?", await digest(id));
    check(row, "Order unavailable.", 404);
    return json(receipt(row));
  }
  return auth(req, env, url);
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    let res;
    try {
      res = await handle(req, env, url);
    } catch (e) {
      res = json(
        { error: e.status ? e.message : "Kitchen unavailable. Please try again." },
        e.status || 500,
      );
    }
    const h = res.headers;
    if (!h.has("cache-control")) h.set("cache-control", "private,no-store");
    h.set("X-Content-Type-Options", "nosniff");
    h.set("Referrer-Policy", "no-referrer");
    h.set(
      "Content-Security-Policy",
      "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; img-src 'self' https: blob: data:; media-src 'self' https: blob:",
    );
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/uploads/")) {
      h.set("Access-Control-Allow-Origin", publicSite);
      h.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
      h.set("Access-Control-Allow-Headers", "Content-Type,Range");
    }
    return res;
  },
};
