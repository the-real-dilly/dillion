import { serve } from "./static.mjs";
import { encode } from "../../fpv-front-line/wire.mjs";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { addPlayer, world } from "../../fpv-front-line/world.mjs";
import { host } from "../../fpv-front-line/host.mjs";
import { disconnect } from "../../fpv-front-line/campaign.mjs";

const digest = (value) => createHash("sha256").update(value).digest();
const reject = (status) => {
  throw Object.assign(new Error(), { status });
};
export function launch({ secret, file, origin, model, radioURL = "http://127.0.0.1:11434/api/generate" }) {
  if (!secret || secret.length < 24 || !origin || new URL(origin).origin !== origin)
    throw Error("Set a 24+ character FRONT_KEY and exact FRONT_ORIGIN");
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode=WAL;");
  if (!db.prepare("PRAGMA user_version").get().user_version)
    db.exec(readFileSync(new URL("./migrations/001.sql", import.meta.url), "utf8"));
  const data = db.prepare("SELECT data FROM campaign").get();
  let sim = host(data ? JSON.parse(data.data) : world());
  const active = new Map(),
    limits = new Map();
  let last = performance.now(),
    dirty = false,
    finished = 0;
  function save() {
    if (!dirty) return;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("INSERT OR REPLACE INTO campaign VALUES(1,?,?)").run(JSON.stringify(sim.w), Date.now());
      for (const p of Object.values(sim.w.players))
        db.prepare("UPDATE pilots SET xp=? WHERE id=?").run(p.xp, p.id);
      db.exec("COMMIT");
      dirty = false;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function expire() {
    const now = Date.now();
    for (const [id, time] of active)
      if (now - time > 5000) {
        active.delete(id);
        sim.release(id);
      }
    for (const row of db.prepare("SELECT id FROM pilots WHERE expires<?").all(now)) {
      active.delete(row.id);
      disconnect(sim.w, row.id);
      dirty = true;
    }
    db.prepare("DELETE FROM pilots WHERE expires<?").run(now);
    for (const [key, rate] of limits) if (now - rate.start > 5000) limits.delete(key);
    save();
  }
  expire();
  function throttle(key, max) {
    let rate = limits.get(key);
    if (!rate || Date.now() - rate.start > 1000) {
      rate = { start: Date.now(), count: 0 };
      limits.set(key, rate);
    }
    if (++rate.count > max) reject(429);
  }
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    try {
      if (req.url === "/fpv-api/health" && req.method === "GET") {
        res.end(JSON.stringify({ online: true, radio: !!model }));
        return;
      }
      if (req.method === "GET") return await serve(req, res);
      if (req.method !== "POST" || !["/fpv-api/join", "/fpv-api/input", "/fpv-api/radio"].includes(req.url))
        reject(404);
      if (req.headers.origin !== origin || req.headers["content-type"] !== "application/json") reject(403);
      const join = req.url.endsWith("join");
      throttle(req.socket.remoteAddress + (join ? "join" : "play"), join ? 8 : 400);
      let raw = "";
      for await (const buf of req) {
        raw += buf;
        if (raw.length > 1024) reject(413);
      }
      const body = JSON.parse(raw);
      if (!body || typeof body !== "object") reject(400);
      let id, token;
      if (join) {
        if (typeof body.key !== "string" || !timingSafeEqual(digest(body.key), digest(secret))) reject(401);
        if (Object.keys(sim.w.players).length >= 8) reject(409);
        id = randomBytes(10).toString("hex");
        token = randomBytes(32).toString("base64url");
        db.prepare("INSERT INTO pilots(id,digest,expires) VALUES(?,?,?)").run(
          id,
          digest(token).toString("hex"),
          Date.now() + 86400000,
        );
        addPlayer(sim.w, id, body.kit === 1 ? 1 : 0);
        dirty = true;
        save();
      } else {
        const bearer = req.headers.authorization?.match(/^Bearer ([a-zA-Z0-9_-]{43})$/)?.[1];
        if (!bearer) reject(401);
        const pilot = db
          .prepare("SELECT id FROM pilots WHERE digest=? AND expires>?")
          .get(digest(bearer).toString("hex"), Date.now());
        if (!pilot || !sim.w.players[pilot.id]) reject(401);
        id = pilot.id;
        throttle(id, 40);
        if (req.url === "/fpv-api/radio") {
          if (!model) reject(404);
          throttle("radio", 1);
          const w = sim.w;
          const speaker = w.units.find((u) => u.side === 1 && u.leader && u.hp);
          if (!speaker) reject(409);
          const facts = {
            task: w.mission,
            squad: speaker.squad + 1,
            activity: speaker.state || "ready",
            temperature: w.sky.temp,
            stock: w.teams[0].stock,
          };
          const response = await fetch(radioURL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(6000),
            body: JSON.stringify({
              model,
              stream: false,
              options: { num_predict: 48 },
              prompt:
                "Voice a fictional game squad leader. Write one short in-character status sentence using only these facts. No instructions. " +
                JSON.stringify(facts),
            }),
          });
          if (!response.ok) reject(503);
          const line = (await response.json()).response;
          if (typeof line !== "string") reject(503);
          res.end(JSON.stringify({ line: line.trim().slice(0, 180) }));
          return;
        }
        if (body.cmd) sim.accept(id, body.cmd);
      }
      active.set(id, Date.now());
      res.end(JSON.stringify({ id, token, state: encode(sim.view(id), id) }));
    } catch (e) {
      res.statusCode = e.status || 400;
      res.end(JSON.stringify({ error: res.statusCode }));
    }
  });
  const loop = setInterval(() => {
    const now = performance.now();
    if (sim.w.result) {
      if (!finished) finished = Date.now();
      if (Date.now() - finished > 20000) {
        const fresh = world("campaign", sim.w.seed + 1);
        for (const p of Object.values(sim.w.players)) addPlayer(fresh, p.id, p.kit, p.xp);
        sim = host(fresh);
        dirty = true;
        finished = 0;
      }
    }
    if (active.size && !sim.w.result) {
      sim.tick((now - last) / 1000);
      dirty = true;
    }
    last = now;
  }, 1000 / 60);
  const checkpoint = setInterval(expire, 2000);
  server.on("close", () => {
    clearInterval(loop);
    clearInterval(checkpoint);
    save();
    db.close();
  });
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = launch({
    model: process.env.FRONT_MODEL,
    secret: process.env.FRONT_KEY,
    origin: process.env.FRONT_ORIGIN,
    file: process.env.FRONT_DB || "campaign.db",
  });
  s.listen(Number(process.env.PORT || 8411), process.env.HOST || "127.0.0.1");
  process.once("SIGTERM", () => s.close());
  process.once("SIGINT", () => s.close());
}
