// THIN AIR — browser smoke test (Playwright + SwiftShader).
// Usage: node thin-air/tests/browser-smoke.cjs [outDir] [port]
// Serves the repo root with python3 -m http.server, drives the game through window.TA and the menus,
// takes screenshots (deviceScaleFactor 1) and fails on any page error (desktop + mobile).
const { chromium } = require("/opt/node-tools/node_modules/playwright");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

const ROOT = path.resolve(__dirname, "../..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "thin-air/tests/out"));
const PORT = +(process.argv[3] || 8791);
const URL = `http://localhost:${PORT}/thin-air.html`;
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = { checks: [], errors: [], perf: {} };
const check = (name, ok, info = "") => { results.checks.push({ name, ok: !!ok, info }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${info ? "  — " + info : ""}`); };

async function openPage(browser, opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource.*404/.test(m.text())) errs.push("console.error: " + m.text()); });
  await page.route("**/version.json*", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(URL, { waitUntil: "load" });
  await page.waitForFunction(() => window.TA && window.TA.ready, null, { timeout: 90000 });
  return { ctx, page, errs };
}

const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + ".png") });
const frames = (page, n, dt = 1 / 60) => page.evaluate(([n, dt]) => { const s = window.TA.frame(dt, n); return { screen: s.screen, phase: s.phase, section: s.section, stats: s.stats, render: s.render, climbers: s.climbers, halluc: s.halluc, hud: s.hud && { warnings: s.hud.warnings, prompts: s.hud.prompts } }; }, [n, dt]);

async function measureFps(page, ms = 3000) {
  return page.evaluate(async (ms) => {
    window.TA_HOLD_RAF = false;
    const t0 = performance.now(); let n = 0;
    await new Promise((res) => { const f = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    const fps = n / ((performance.now() - t0) / 1000);
    window.TA_HOLD_RAF = true;
    return { fps: +fps.toFixed(1), info: window.TA.renderInfo() };
  }, ms);
}

(async () => {
  const server = spawn("python3", ["-m", "http.server", String(PORT)], { cwd: ROOT, stdio: "ignore" });
  await sleep(800);
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  try {
    // ------------------------------------------------------------ desktop
    const { ctx, page, errs } = await openPage(browser, { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const gl = await page.evaluate(() => { const r = window.TA.sim && document.getElementById("view").getContext("webgl2"); return r ? r.getParameter(r.VERSION) : "?"; });
    results.perf.gl = gl;
    await page.evaluate(() => window.TA.clearSave());
    await sleep(1200);
    await shot(page, "title");
    check("title screen shown", (await page.evaluate(() => window.TA.screen())) === "title");
    results.perf.title = await measureFps(page, 2000);
    // menus: title -> setup -> start
    await page.click('[data-screen="title"] [data-act="play"]');
    await sleep(300);
    check("setup screen shown", (await page.evaluate(() => window.TA.screen())) === "setup");
    await page.click('[data-screen="setup"] .opt[data-k="difficulty"][data-v="\\"normal\\""]');
    await shot(page, "setup");
    await page.click('[data-screen="setup"] [data-act="start"]');
    await sleep(400);
    check("setup -> climb", (await page.evaluate(() => window.TA.screen())) === "climb");
    results.perf.climbIcefall = await measureFps(page, 3000);
    await page.evaluate(() => { window.TA_HOLD_RAF = true; });

    // each section start + chase view
    const secIds = ["icefall", "couloir", "shoulder", "serac", "ridge"];
    for (let i = 0; i < 5; i++) {
      await page.evaluate((i) => window.TA.start({ section: i, team: 2, seed: 11 + i, difficulty: "normal" }), i);
      const st = await frames(page, 120);
      check(`section ${i + 1} (${secIds[i]}) starts and climbs`, st.screen === "climb" && st.section === i && st.phase === "climb", `calls ${st.render.calls}, tris ${st.render.triangles}`);
      results.perf["section" + i] = { ...st.render, ...(await page.evaluate(() => window.TA.profile(120))) };
      await shot(page, `chase-${i + 1}-${secIds[i]}`);
    }

    // real keyboard / mouse input: hold W to walk; alternate LMB/RMB kick-steps on the couloir
    await page.evaluate(() => window.TA.start({ section: 0, team: 2, seed: 21 }));
    const s0 = await page.evaluate(() => window.TA.state().climbers.find((c) => c.isLocal).routeS);
    await page.keyboard.down("KeyW");
    await frames(page, 300);
    await page.keyboard.up("KeyW");
    const s1 = await page.evaluate(() => window.TA.state().climbers.find((c) => c.isLocal).routeS);
    check("keyboard: holding W walks the player up the route", s1 - s0 > 5, `${(s1 - s0).toFixed(1)} m in 5 s`);
    await page.evaluate(() => { const TA = window.TA; TA.start({ section: 1, team: 2, seed: 2, position: "lead" }); TA.teleportS(TA.M.fixedRopes[0].s0 + 25); });
    await frames(page, 20);
    const k0 = await page.evaluate(() => window.TA.state().stats.steps || 0);
    const k0s = await page.evaluate(() => window.TA.state().climbers.find((c) => c.isLocal).routeS);
    for (let i = 0; i < 16; i++) {
      await page.mouse.move(640, 360);
      await page.mouse.down({ button: i % 2 ? "right" : "left" });
      await page.mouse.up({ button: i % 2 ? "right" : "left" });
      await frames(page, 38);
    }
    const k1 = await page.evaluate(() => { const s = window.TA.state(); return { steps: s.stats.steps || 0, s: s.climbers.find((c) => c.isLocal).routeS, gait: s.climbers.find((c) => c.isLocal).gait }; });
    check("mouse: alternating LMB/RMB kick-steps climb the couloir", k1.s - k0s > 2, `${(k1.s - k0s).toFixed(1)} m, steps ${k1.steps - k0}, gait ${k1.gait}`);

    // features: ladder over a crevasse slot, fixed rope in the couloir
    await page.evaluate(() => { const TA = window.TA; TA.start({ section: 0, team: 2, seed: 2 }); TA.teleportS(TA.M.ladders[0].s0 - 7); });
    await frames(page, 60);
    await shot(page, "ladder-crevasse");
    await page.evaluate(() => { const TA = window.TA; TA.start({ section: 1, team: 2, seed: 2 }); TA.teleportS(TA.M.fixedRopes[0].s0 + 25); });
    await frames(page, 60);
    await shot(page, "fixed-rope");

    // forced fall + catch (shoulder: player in the middle braced, the last climber slips below)
    await page.evaluate(() => { const TA = window.TA; TA.start({ section: 2, team: 2, seed: 5, position: "middle" }); TA.teleportS(TA.M.sections[2].s0 + 150); });
    await frames(page, 60);
    await page.evaluate(() => window.TA.brace(true));
    await frames(page, 30);
    const before = await page.evaluate(() => window.TA.state().stats.catches);
    await page.evaluate(() => { const s = window.TA.state(); const last = s.climbers[s.climbers.length - 1]; window.TA.forceSlip(last.id); });
    let caught = false;
    for (let k = 0; k < 60; k++) {
      const st = await frames(page, 5);
      if (k === 6) await shot(page, "fall");
      if (st.stats.catches > before) { caught = true; await frames(page, 8); await shot(page, "fall-catch"); break; }
    }
    check("forced fall is caught by the braced team", caught);
    await page.evaluate(() => window.TA.brace(false));
    await frames(page, 30);

    // hallucination + ping
    await page.evaluate(() => { const TA = window.TA; TA.start({ section: 2, team: 2, seed: 9 }); });
    await frames(page, 30);
    await page.evaluate(() => window.TA.setHypoxia(0.72));
    const inst = await page.evaluate(() => { const h = window.TA.forceHallucination("pickle-deckchair", 11); return h ? { id: h.id, x: h.x, y: h.y, z: h.z, scale: h.scale } : null; });
    await frames(page, 100);
    await shot(page, "hallucination");
    check("hallucination spawns", !!inst, inst ? inst.id : "");
    const pr = inst ? await page.evaluate((h) => window.TA.ping({ x: h.x, y: h.y + 1.2 * (h.scale || 1), z: h.z }), inst) : null;
    check("ping on a hallucination -> teammate sees nothing", pr && pr.kind === "hallucination", JSON.stringify(pr));
    await frames(page, 20);
    await shot(page, "hallucination-ping");
    // hypoxia high
    await page.evaluate(() => { window.TA.setHypoxia(0.97); window.TA.setO2(0.05); });
    await frames(page, 90);
    await shot(page, "hypoxia-high");
    await page.evaluate(() => window.TA.setHypoxia(-1));

    // camp screen + continue
    await page.evaluate(() => { window.TA.start({ section: 0, team: 2, seed: 4 }); window.TA.completeSection(); });
    let st = await frames(page, 120);
    check("camp screen after a section", st.screen === "camp", st.screen);
    await shot(page, "camp");
    await page.click('[data-screen="camp"] [data-act="continue"]');
    st = await frames(page, 30);
    check("camp -> next section", st.screen === "climb" && st.section === 1, `section ${st.section}`);
    const saved = await page.evaluate(() => window.TA.flow.save.unlocked);
    check("camp unlock saved", saved >= 1, `unlocked ${saved}`);

    // Simultaneous slips at +100 reach the slide screen. At +150 the team catches both falls.
    await page.evaluate(() => { const TA = window.TA; TA.start({ section: 2, team: 1, seed: 8, position: "lead" }); TA.teleportS(TA.M.sections[2].s0 + 100); });
    await frames(page, 30);
    await page.evaluate(() => { const s = window.TA.state(); for (const c of s.climbers) window.TA.forceSlip(c.id); });
    let fellSeen = false;
    for (let k = 0; k < 60 && !fellSeen; k++) { st = await frames(page, 10); if (k === 6) await shot(page, "team-slide"); fellSeen = st.screen === "fell"; }
    check("team slide -> 'You slid back' screen", fellSeen, st.screen);
    await shot(page, "fell");
    if (fellSeen) { await page.click('[data-screen="fell"] [data-act="retry"]'); st = await frames(page, 10); check("fell -> retry", st.screen === "climb"); }

    // pause + settings
    await page.evaluate(() => window.TA.pause(true));
    await frames(page, 2);
    check("pause screen", (await page.evaluate(() => window.TA.screen())) === "pause");
    await shot(page, "pause");
    await page.click('[data-screen="pause"] [data-act="settings"]');
    await frames(page, 2);
    await shot(page, "settings");
    await page.click('[data-screen="settings"] [data-act="back"]');
    await page.click('[data-screen="pause"] [data-act="resume"]');
    st = await frames(page, 5);
    check("resume", st.screen === "climb");

    // summit
    await page.evaluate(() => { window.TA.start({ section: 4, team: 2, seed: 3 }); window.TA.teleportS(window.TA.M.sections[4].s1 - 4); });
    st = await frames(page, 60);
    if (st.phase !== "summit") await page.evaluate(() => window.TA.completeSection());
    for (let k = 0; k < 10 && st.screen !== "summit"; k++) st = await frames(page, 30);
    await sleep(100);
    check("summit screen", st.screen === "summit", st.screen);
    await shot(page, "summit");
    results.errors.push(...errs.map((e) => "desktop " + e));
    check("desktop: zero page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
    await ctx.close();

    // ------------------------------------------------------------ mobile
    const m = await openPage(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
    await sleep(1000);
    await shot(m.page, "mobile-title");
    await m.page.tap('[data-screen="title"] [data-act="play"]');
    await sleep(300);
    await shot(m.page, "mobile-setup");
    await m.page.tap('[data-screen="setup"] [data-act="start"]');
    await sleep(300);
    results.perf.mobile = await measureFps(m.page, 2500);
    await m.page.evaluate(() => { window.TA_HOLD_RAF = true; });
    const ms = await frames(m.page, 60);
    check("mobile: climb starts (low quality)", ms.screen === "climb", await m.page.evaluate(() => window.TA.state().quality));
    await shot(m.page, "mobile-climb");
    await m.page.evaluate(() => { window.TA.start({ section: 3, team: 2, seed: 2 }); });
    await frames(m.page, 90);
    await shot(m.page, "mobile-serac");
    results.errors.push(...m.errs.map((e) => "mobile " + e));
    check("mobile: zero page errors", m.errs.length === 0, m.errs.slice(0, 3).join(" | "));
    await m.ctx.close();
  } catch (e) {
    console.error(e);
    check("no exceptions in the test driver", false, e.message);
  } finally {
    await browser.close();
    server.kill();
  }
  console.log("\nPERF", JSON.stringify(results.perf, null, 1));
  const failed = results.checks.filter((c) => !c.ok);
  console.log(`\n${results.checks.length - failed.length}/${results.checks.length} checks passed; screenshots in ${OUT}`);
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 1));
  process.exit(failed.length ? 1 : 0);
})();
