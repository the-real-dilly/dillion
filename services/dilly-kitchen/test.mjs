import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "./dist/server/index.js";
import { fixture } from "./fixture.mjs";
import * as OTPAuth from "otpauth";
const env = fixture(),
  origin = "https://deli.example.test";
let cookie = "";
async function call(path, body, admin = false, expected = 200) {
  const headers = admin
    ? {
        "oai-authenticated-user-id": "owner",
        "oai-authenticated-user-email": env.KITCHEN_OWNER_EMAIL,
        origin,
        cookie,
      }
    : {};
  const req = new Request(origin + path, {
    headers,
    ...(body ? { method: "POST", body: body instanceof Blob ? body : JSON.stringify(body) } : {}),
  });
  if (body instanceof Blob) req.headers.set("Content-Length", String(body.size));
  if (body) req.headers.set("Content-Type", body.type || "application/json");
  const res = await worker.fetch(req, env);
  if (res.headers.has("Set-Cookie")) cookie = res.headers.get("Set-Cookie").split(";")[0];
  if (!admin && path.startsWith("/api/"))
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://dillion.dillonmay.com");
  const raw = await res.text();
  assert.equal(res.status, expected, path + " " + raw.slice(0, 90));
  return res.headers.get("Content-Type")?.includes("json") ? JSON.parse(raw) : raw;
}
test("owner verification, upload, publishing and pickup lifecycle", async () => {
  await call("/admin/orders", null, false, 403);
  await call("/admin/orders", null, true, 401);
  await call("/enroll", null, false, 403);
  const seed = await call("/enroll", null, true);
  const otp = new OTPAuth.TOTP({ secret: seed.key });
  await call("/verify", { code: "wrong" }, true, 400);
  const code = otp.generate();
  await call("/verify", { code }, true);
  await call("/verify", { code }, true, 401);
  assert.deepEqual(await call("/enroll", null, true), {});
  assert.match(await call("/kitchen/", null, true), /Order queue/);
  const { url } = await call("/admin/upload", new Blob(["hello"], { type: "image/jpeg" }), true);
  assert.equal(await call(new URL(url).pathname), "hello");
  const entry = { id: "one", title: "Test", kind: "photo", image: url, description: "Caption" };
  await call("/admin/publish", { id: "one", entry, revision: 0 }, true);
  await call("/admin/publish", { id: "one", entry: null, revision: 0, edit: true }, true, 409);
  assert.equal((await call("/api/posts"))[0].title, entry.title);
  await call("/admin/publish", { id: "one", entry: null, revision: 1, edit: true }, true);
  const { value } = await call("/admin/menu", null, true);
  assert.equal(value.open, false);
  const menu = { ...value, open: true, day: "2099-12-12", address: "Pickup desk", capacity: 1 };
  await call("/admin/menu", { value: menu, revision: 0 }, true);
  const available = await call("/api/menu");
  const item = {
    size: "half",
    bread: "white",
    qty: 1,
    meats: ["ham"],
    toppings: ["lettuce"],
    sauce: "dry",
    cheese: "none",
  };
  const order = {
    id: crypto.randomUUID(),
    pickup: available.slots[0],
    revision: 1,
    items: [item],
    name: "Test",
    phone: "3155550100",
    note: "Test",
    total: menu.half,
  };
  await call("/api/orders", { ...order, total: 1 }, false, 409);
  await call("/api/orders", { ...order, items: [{ ...item, toppings: ["bad"] }] }, false, 400);
  const receipt = await call("/api/orders", order, false, 201);
  assert.deepEqual(await call("/api/orders", order), receipt);
  await call("/api/orders", { ...order, id: crypto.randomUUID() }, false, 409);
  const queue = await call("/admin/orders", null, true);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].phone, order.phone);
  assert.equal(receipt.phone, undefined);
  const ticket = receipt.ticket;
  await call("/admin/status", { ticket, before: "new", after: "ready" }, true, 400);
  let before = "new";
  for (const after of ["accepted", "making", "ready", "picked"]) {
    await call("/admin/status", { ticket, before, after }, true);
    assert.equal((await call("/api/track", { id: order.id })).status, after);
    before = after;
  }
  await call("/logout", {}, true);
  await call("/admin/orders", null, true, 401);
});
