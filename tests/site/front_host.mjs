import { decoder } from "../../fpv-front-line/wire.mjs";
import test from "node:test";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
import { launch } from "../../services/front-line/server.mjs";
import { host } from "../../fpv-front-line/host.mjs";
import { world, addPlayer } from "../../fpv-front-line/world.mjs";
test("dedupe, one-shot actions and dropped input expires", () => {
  const w = world(),
    p = addPlayer(w, "test"),
    h = host(w);
  h.accept("test", { seq: 2, action: "switch", move: 1 });
  h.accept("test", { seq: 1, move: -1 });
  h.advance();
  h.advance();
  assert.equal(p.seq, 2);
  assert.equal(p.drone, null);
  assert.ok(p.speed > 0);
  for (let i = 0; i < 150; i++) h.advance();
  assert.ok(p.speed < 0.01);
});
test("two clients, server validation, migration, session recovery across process restart", async (t) => {
  const dir = mkdtempSync("/tmp/front-host-"),
    opts = {
      file: dir + "/test.db",
      secret: "simulation-only-integration-key",
      origin: "https://example.org",
    };
  let s, url;
  const open = async () => {
    s = launch(opts);
    s.listen(0, "127.0.0.1");
    await once(s, "listening");
    url = "http://127.0.0.1:" + s.address().port + "/fpv-api/";
  };
  const stop = () => new Promise((ok) => s.close(ok));
  t.after(async () => {
    if (s.listening) await stop();
    rmSync(dir, { recursive: true });
  });
  await open();
  const send = async (path, body, token, expected = 200) => {
    const r = await fetch(url + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: opts.origin, Authorization: "Bearer " + token },
      body: JSON.stringify(body),
    });
    assert.equal(r.status, expected);
    const d = await r.json();
    if (d.state) d.state = decoder()(d.state);
    return d;
  };
  await send("join", { key: "bad" }, null, 401);
  const a = await send("join", { key: opts.secret }),
    b = await send("join", { key: opts.secret });
  assert.notEqual(a.id, b.id);
  assert.ok(b.state.players[a.id]);
  await send("input", {}, "none", 401);
  await send("input", { cmd: { seq: 1, turn: 5 } }, a.token, 400);
  await send("input", { cmd: { seq: 1, move: 1, xp: 1000000 } }, a.token);
  await new Promise((ok) => setTimeout(ok, 160));
  const state = (await send("input", {}, b.token)).state;
  const mine = (await send("input", {}, a.token)).state.players[a.id];
  assert.equal(mine.xp, 0);
  assert.equal(mine.seq, 1);
  assert.equal(state.players[a.id].xp, undefined);
  assert.ok(state.players[a.id].drone.z < a.state.players[a.id].drone.z);
  await stop();
  await open();
  const restored = await send("input", {}, a.token);
  assert.equal(restored.id, a.id);
  assert.ok(restored.state.frame >= state.frame);
});
import { createServer } from "node:http";
test("optional dialogue adapter receives world facts only", async (t) => {
  const mock = createServer(async (req, res) => {
    let body = "";
    for await (const buf of req) body += buf;
    const prompt = JSON.parse(body).prompt;
    assert.ok(prompt.includes("temperature") && !prompt.includes("abcdef012345"));
    res.end(JSON.stringify({ response: "Checking stock." }));
  });
  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");
  const opts = {
    origin: "https://example.org",
    secret: "abcdef012345abcdef012345",
    file: ":memory:",
    model: "test",
    radioURL: "http://127.0.0.1:" + mock.address().port,
  };
  const server = launch(opts);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    mock.close();
    server.close();
  });
  const send = (path, token) =>
    fetch("http://127.0.0.1:" + server.address().port + "/fpv-api/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: opts.origin, Authorization: "Bearer " + token },
      body: JSON.stringify({ key: opts.secret }),
    });
  const pilot = await (await send("join")).json();
  assert.equal((await (await send("radio", pilot.token)).json()).line, "Checking stock.");
});
import { encode } from "../../fpv-front-line/wire.mjs";
import { integrate } from "../../fpv-front-line/physics.mjs";
import { focus, zero } from "../../fpv-front-line/world.mjs";
test("wire includes all state for predicted suspension", () => {
  const s = world(),
    p = addPlayer(s, "p");
  p.drone = null;
  p.car = "rover";
  const decoded = decoder()(encode(s, "p"));
  const rover = focus(decoded, decoded.players.p);
  for (let i = 0; i < 60; i++) integrate(decoded, rover, { ...zero, move: 1 });
  assert.ok(Number.isFinite(rover.y) && rover.z < 148);
});
