"""Browser test for the local race, generated soundtrack, replay and shared ghost."""
import os
import shutil
import sys
import wave

from playwright.sync_api import expect, sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3817").rstrip("/") + "/dilly-ai/"


def run(page):
    page.goto(BASE + "#command", wait_until="domcontentloaded")
    page.fill("#prompt", "/forge fast frozen peaks")
    page.press("#prompt", "Enter")
    expect(page.locator("#course-name")).to_have_text("Polar Ridge · Turbo")
    assert "frozen" not in page.url
    page.click('[href="#compose"]')
    page.fill("#idea", "industrial night")
    page.press("#idea", "Enter")
    expect(page.locator("#style")).to_have_value("2")
    page.click("#listen")
    page.click("[data-part='0']")
    expect(page.locator("[data-part='0']")).to_have_attribute("aria-pressed", "false")
    with page.expect_download() as event:
        page.click("#wav")
    with wave.open(str(event.value.path())) as wav:
        assert wav.getframerate() == 24000 and wav.getnchannels() == 1
        assert abs(wav.getnframes()/24000 - 32*60/148) < 0.01
        assert any(wav.readframes(10000))
    page.click('[href="#forge"]')
    page.click("#start-run")
    page.keyboard.down("ArrowRight")
    page.wait_for_timeout(500)
    page.keyboard.up("ArrowRight")
    page.click("#start-run")
    expect(page.locator("#start-run")).to_have_text("Resume")
    page.click("#start-run")
    bounds = page.locator("#creative-tool canvas").bounding_box()
    x, y = bounds["x"] + bounds["width"] * .2, bounds["y"] + bounds["height"] / 2
    page.mouse.move(x,y)
    page.mouse.down()
    page.wait_for_timeout(500)
    page.mouse.up()
    page.wait_for_selector("#watch:visible", timeout=27000)
    points = page.inner_text("#points")
    page.click("#watch")
    assert "Your last race" in page.inner_text("#race-note")
    page.click("#slow")
    page.click("#start-run")
    page.wait_for_function("Number(document.querySelector('#seek-run').value)>0")
    page.locator("#seek-run").press("End")
    assert points == page.inner_text("#points")
    page.click("#share-race")
    expect(page.locator("#race-note")).to_contain_text("copied")
    url = page.evaluate("navigator.clipboard.readText()")
    assert "#forge=" in url and "frozen" not in url and "industrial" not in url
    assert len(set(url.split(".")[-1])) > 8
    page.goto(url, wait_until="domcontentloaded")
    expect(page.locator("#course-name")).to_have_text("Polar Ridge · Turbo")
    expect(page.locator("#race-note")).to_contain_text("Beat " + points.split()[0] + " points")
    page.goto(BASE + "#forge=bad-code", wait_until="domcontentloaded")
    expect(page.locator("#race-note")).to_contain_text("Invalid challenge")
    assert page.evaluate("document.querySelector('#panel').scrollWidth <= document.querySelector('#panel').clientWidth")


if __name__ == "__main__":
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"))
        errors = []
        page = browser.new_page(viewport=dict(width=390, height=844), has_touch=True,
                                permissions=["clipboard-read", "clipboard-write"])
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(8000)
        run(page)
        assert not errors, errors
        print("Race, mix, replay and shared ghost passed")
        browser.close()
