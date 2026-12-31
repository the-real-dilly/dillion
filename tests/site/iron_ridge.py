"""Serve the project root locally and pass its URL, or test the deployed Pages site."""
from playwright.sync_api import sync_playwright, expect
import os
import shutil
import sys

base = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3817').rstrip('/') + '/'


def test_game(browser, width, height):
    page = browser.new_page(viewport={"width": width, "height": height},
                            has_touch=width < 900, reduced_motion="reduce")
    page.set_default_timeout(35000)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.goto(base, wait_until="domcontentloaded")
    expect(page.locator("#hero-play")).to_have_attribute("href", "iron-ridge/", timeout=20000)
    page.fill("#filter-games", "tank")
    expect(page.locator(".dg-game:visible")).to_have_count(1)
    page.click(".dg-game:visible .dg-shot")
    page.click("#manual")
    page.click("#actions .gold")
    page.click("#models button:nth-child(2)")
    page.select_option("#map", "1")
    page.click("#deploy")
    page.wait_for_selector("#hud")
    if width < 900:
        page.tap("#aim")
        page.tap("#shoot")
        page.tap("#scope")
        expect(page.locator("#scope")).to_have_class("on", timeout=25000)
    else:
        page.keyboard.press("f")
        page.keyboard.down("w")
        page.keyboard.down("Space")
        page.wait_for_timeout(1200)
        page.keyboard.up("Space")
        page.keyboard.up("w")
        page.keyboard.press("Escape")
        page.click("#actions .gold")
    page.click("#pause")
    page.click("#actions button:last-child")
    page.reload()
    expect(page.locator('#models [aria-pressed="true"]')).to_contain_text("Kestrel")
    expect(page.locator("#map")).to_have_value("1")
    assert not errors, errors
    print("Iron Ridge passed", width, height, flush=True)
    page.close()


def test_loading(browser):
    page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
    # Hold the renderer download until the garage is visible on a cold visit.
    pending = []
    page.route("**/vendor/three.module.js", lambda route: pending.append(route))
    page.goto(base + "iron-ridge/", wait_until="commit")
    page.wait_for_selector("#manual")
    for control in ["#manual", "#audio", "#map", "#deploy"]:
        expect(page.locator(control)).to_be_disabled()
    assert len(pending) == 1
    pending[0].continue_()
    page.tap("#manual")
    expect(page.locator("#panel")).to_be_visible()
    for control in ["#manual", "#audio", "#map", "#deploy"]:
        expect(page.locator(control)).to_be_enabled()
    print("Cold start passed", flush=True)
    page.close()


def test_rematch(browser):
    page = browser.new_page(viewport={"width": 840, "height": 490})
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    # Accelerate only the first round, retaining the actual simulation and renderer.
    page.route("**/iron-ridge/battle.mjs?*", lambda route: route.fulfill(
        content_type="text/javascript",
        body="""
        export * from './battle.mjs';
        import { tick as step } from './battle.mjs';
        let finished = false;
        export function tick(field, controls, dt) {
          for (let i = 0; i < (finished ? 1 : 120); i++) step(field, controls, dt);
          if (field.result) finished = true;
        }
        """))
    page.goto(base + "iron-ridge/")
    page.click("#deploy")
    page.wait_for_selector("#panel[open]", timeout=65000)
    assert page.inner_text("#heading").lower() in ("victory", "defeat", "draw")
    assert page.evaluate("JSON.parse(localStorage.getItem('iron-ridge-v1')).stats.battles") == 1
    page.click("#actions .gold")
    page.keyboard.press("Escape")
    expect(page.locator("#heading")).to_have_text("Paused", timeout=25000)
    assert not errors, errors
    print("Rematch and career stats passed", flush=True)
    page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"),
                                     args=["--enable-unsafe-swiftshader"])
    for size in [(1200, 720), (390, 844)]:
        test_game(browser, *size)
    if base.startswith("http://127.0.0.1:"):
        test_loading(browser)
        test_rematch(browser)
    browser.close()
