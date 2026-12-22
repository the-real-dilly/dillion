"""Serve with HTTP byte range support or pass the deployed site root as an argument."""
import os
import shutil
import sys

from playwright.sync_api import sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3861").rstrip("/") + "/"


def check(page):
    movies = []
    page.on("request", lambda r: movies.append(r.url) if "child-process" in r.url and ".mp4" in r.url else None)
    page.goto(BASE + "#child-process", wait_until="domcontentloaded")
    promo = page.locator("#child-process")
    promo.wait_for()
    assert not movies
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    promo.locator(".dg-actions button").click()
    page.wait_for_function("document.querySelector('#child-process video').currentTime > 0.1")
    assert promo.locator("video").evaluate("v => v.duration === 14")
    assert movies and all("child-process-teaser.mp4" in url for url in movies)
    page.keyboard.press("Escape")
    page.wait_for_selector("#child-process video[src]", state="detached")
    page.evaluate("location.hash = '#/games'")
    page.wait_for_selector("#app > #dg-catalog:first-child")
    promo.locator(".dg-actions button").click()
    promo.locator("dialog button").click()
    page.wait_for_selector("#child-process video[src]", state="detached")
    promo.locator(".dg-actions a").click()
    page.wait_for_selector("#spotlight .child-process")
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    assert page.url.endswith("dilly-studios.html#child-process")
    page.click('#spotlight [data-action="more"]')
    assert page.get_attribute("#details [download]", "href") == "films/child-process.mp4"
    assert "Creating child" in page.text_content("#details details")
    page.click("#details .primary")
    page.wait_for_function("document.querySelector('#theater video').currentTime > 0.1")
    player = page.locator("#theater video")
    assert player.get_attribute("src") == "films/child-process.mp4"
    assert player.evaluate("v => v.duration === 54 && v.videoWidth === 1600")
    player.evaluate("v => v.currentTime = 43")
    page.wait_for_function("document.querySelector('#theater video').currentTime > 43.1")
    page.click('[data-action="close"]')
    page.click('a[href="#search"]')
    page.fill("#query", "child process")
    assert page.locator(".card").count() == 1
    assert page.locator('.card[data-film="child-process"] .progress').count() == 1


if __name__ == "__main__":
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"))
        for width, height in ((1440, 900), (390, 844), (320, 620)):
            page = browser.new_page(viewport={"width": width, "height": height}, has_touch=width < 600)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            check(page)
            assert not errors, errors
            page.close()
            print(f"Child Process passed at {width} × {height}", flush=True)
        browser.close()
