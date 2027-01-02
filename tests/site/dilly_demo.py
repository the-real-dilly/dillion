"""Smoke test with Playwright and Chromium. Serve the repo root on port 3817 first."""
import os
import shutil
import sys
from playwright.sync_api import sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3817").rstrip("/") + "/"


def send(page, text):
    page.fill("#prompt", text)
    page.press("#prompt", "Enter")


def gaming(page):
    page.goto(BASE, wait_until="domcontentloaded")
    page.wait_for_selector("#hero-play")
    assert page.locator(".dg-game").count() == 20
    assert "Redesigned by Dilly AI 2.0" in page.inner_text(".dg-credit")
    assert page.get_attribute(".dg-studio", "href") == "dilly-studios.html"
    assert page.get_attribute("#hero-play", "href") == "fpv-front-line/"
    assert page.get_attribute(".dg-deli", "href") == "dilly-deli/"
    for expected in ["iron-ridge/", "blackout/", "thin-air.html", "saltbound/", "dilly-gone-mad.html#play", "after-hours/", "deli-tycoon/", "fpv-front-line/"]:
        page.click("#dg-next")
        assert page.get_attribute("#hero-play", "href") == expected
    page.click('a[href="#dg-catalog"]')
    page.fill("#filter-games", "snowboard")
    assert page.locator(".dg-game:visible").count() == 1
    assert "High Peaks" in page.inner_text(".dg-game:visible")
    page.fill("#filter-games", "unmatched-term")
    assert page.is_visible("#game-status")
    page.fill("#filter-games", "")
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    page.click("#menuBtn")
    page.click('#drawer a[href="#/games"]')
    page.wait_for_selector('#app a[href="dilly-studios.html"]')
    page.click(".brand")
    page.click(".dg-ai")
    page.wait_for_selector("#demoBtn")


def check_playback(page, key):
    player = page.locator("#theater video")
    page.wait_for_function("document.querySelector('#theater video').currentTime > 0.1")
    assert player.get_attribute("src").endswith("/" + key + ".mp4")
    expected = 69 if key == "reacts" else 48
    assert abs(player.evaluate("v => v.duration") - expected) < 0.5


def new_movies(page):
    page.click('.film-links a[href="#movies"]')
    for key, badge in [("reacts", "Parody"), ("frontier", "Draft")]:
        card = page.locator(f'.film[data-film="{key}"]')
        assert card.locator("small").text_content() == badge
        card.click()
        check_playback(page, key)
        page.click("#close")
    page.click('.row a[href="#director"]')
    for index, key in enumerate(("reacts", "frontier")):
        page.click(f'[data-src="{key}"]')
        assert page.locator(".timeline button").nth(index).inner_text().lower().endswith(key)
    page.click("#exit")
    page.goto(BASE + "dilly-studios.html")
    for key in ("reacts", "frontier"):
        page.click(f'[data-film="{key}"] .tile')
        check_playback(page, key)
        page.click('[data-action="close"]')


def demo(page, reduced):
    page.click("#demoBtn")
    page.wait_for_function('document.querySelector("#theater video").currentTime > 0.1')
    assert page.eval_on_selector("#theater video", "e=>e.duration") == 40
    page.click("#close")
    page.keyboard.press("/")
    page.wait_for_selector("#picker")
    assert page.locator("#options [role=option]").count() == 33
    page.press("#prompt", "ArrowDown")
    assert page.get_attribute("#prompt", "aria-activedescendant") == "cmd-story"
    page.press("#prompt", "Escape")
    assert not page.is_visible("#picker") and page.is_visible("#lab")
    page.fill("#prompt", "/pos")
    page.press("#prompt", "Tab")
    assert page.input_value("#prompt") == "/poster "
    send(page, "/poster Paper Moon")
    page.wait_for_selector("#poster-title")
    assert page.input_value("#poster-title") == "Paper Moon" and "Moon" not in page.url
    page.click('.labbar a[href="#command"]')
    send(page, "/worlds Aurora")
    page.wait_for_selector("#world-name")
    assert page.input_value("#world-name") == "Aurora" and "Aurora" not in page.url
    page.click('.labbar a[href="#command"]')
    send(page, "How does deep learning work?")
    if not reduced:
        page.wait_for_selector('#phase:text("Connecting ideas")')
        assert page.is_visible("#instant")
    else:
        assert not page.is_visible("#flight")
    page.wait_for_selector("#log article")
    assert "connected units" in page.inner_text("#log")
    page.click("#slash")
    page.click("#cmd-warp")
    if not reduced:
        page.click("#instant")
    assert page.get_attribute("body", "data-scene") == "1"
    send(page, "/story <i>Red Sky</i>")
    if not reduced:
        page.keyboard.press("Escape")
    page.wait_for_selector("#log article:nth-child(2)")
    assert not page.locator("#log i").count()
    assert "<i>Red Sky</i>" in page.inner_text("#log")
    page.press("#prompt", "ArrowUp")
    assert "Red Sky" in page.input_value("#prompt")
    send(page, "/clear")
    assert page.is_visible("#greeting") and not page.inner_text("#log")
    send(page, "films")
    assert "Summit Fever" in page.inner_text("#log")
    for key in ("reacts", "frontier"):
        send(page, "/play " + key)
        check_playback(page, key)
        page.click("#close")
    send(page, "/remix")
    page.wait_for_selector(".timeline")
    assert len(set(page.url.split("=")[-1].split(","))) == 3
    page.click('.labbar a[href="#command"]')
    send(page, "When is the launch?")
    page.click('.labbar a[href="#movies"]')
    page.wait_for_selector(".film")
    assert page.locator(".film").count() == 10
    page.click('.film[data-film="stratos-demo"]')
    page.wait_for_function("document.querySelector('#theater video').currentTime > 0.1")
    assert page.eval_on_selector("#theater video", "v => v.duration === 44 && v.textTracks.length === 1")
    page.click("#close")
    assert page.evaluate("document.querySelector('#panel').scrollWidth <= document.querySelector('#panel').clientWidth")
    page.click("#exit")


if __name__ == "__main__":
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"))
        for width, height, reduced in [(1440, 900, False), (390, 844, True), (320, 620, True)]:
            errors = []
            page = browser.new_page(viewport={"width": width, "height": height}, has_touch=width<600,
                                    reduced_motion="reduce" if reduced else "no-preference")
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.set_default_timeout(12000)
            gaming(page)
            demo(page, reduced)
            new_movies(page)
            assert not errors, errors
            print(f"Passed at {width} × {height}", flush=True)
            page.close()
        browser.close()
