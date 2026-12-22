"""Play After Hours in Chromium against a local or deployed Dillion site."""
import os
import shutil
import sys

from playwright.sync_api import expect, sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3817").rstrip("/") + "/"


def check_loading(browser):
    page = browser.new_page(viewport=dict(width=390, height=844), has_touch=True)
    pending = []
    page.route("**/produce.js*", lambda route: pending.append(route))
    page.goto(BASE + "after-hours/", wait_until="commit")
    expect(page.locator("#play")).to_be_disabled()
    expect(page.locator("#guide")).to_be_disabled()
    for _ in range(60):
        if pending:
            break
        page.wait_for_timeout(100)
    assert pending, "Game module was never requested"
    for route in pending:
        route.continue_()
    page.tap("#play")
    expect(page.locator("#hud")).to_be_visible()
    page.close()


def check(browser, touch):
    size = dict(width=390, height=844) if touch else dict(width=1280, height=800)
    page = browser.new_page(viewport=size, has_touch=touch)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(9000)
    # Align the first toss at its apex to test one continuous cut across all three items.
    page.add_init_script('if(location.pathname.endsWith("/after-hours/")) Math.random = () => .5')
    page.goto(BASE + "#dg-catalog", wait_until="domcontentloaded")
    page.fill("#filter-games", "fruit slicing")
    expect(page.locator(".dg-game:visible")).to_have_count(1)
    page.click(".dg-game:visible a.dg-shot")
    page.click("#guide")
    expect(page.locator("#heading")).to_have_text("How to play")
    page.click("#cancel")
    page.click("#sound")
    page.click("#play")
    expect(page.locator("#recipe")).to_have_text("Sunrise cup")
    y = round(size["height"] * .395)
    right = size["width"] - 10
    session = page.context.new_cdp_session(page)
    page.wait_for_timeout(1060)
    if touch:
        for event, x in [("touchStart", 8), ("touchMove", right), ("touchEnd", None)]:
            session.send("Input.dispatchTouchEvent", {"type": event, "touchPoints": [] if not x else [dict(x=x, y=y)]})
    else:
        page.mouse.move(8, y)
        page.mouse.down()
        page.mouse.move(right, y)
        page.mouse.up()
    expect(page.locator("#score")).to_have_text("400")
    expect(page.locator("#order-id")).to_have_text("Ticket 02")
    page.click("#pause")
    expect(page.locator("#heading")).to_have_text("On break")
    clock = page.inner_text("#timer")
    page.wait_for_timeout(1100)
    assert page.inner_text("#timer") == clock
    page.click("#confirm")
    # The third wave always includes a four-second hot-pan penalty.
    page.wait_for_function("document.querySelector('#hint').textContent.includes('Avoid hot pans')")
    page.wait_for_timeout(690)
    before = int(page.inner_text("#timer"))
    for key in "123456":
        page.keyboard.press(key)
    assert before - int(page.inner_text("#timer")) in (4, 5)
    if touch:
        page.keyboard.press("p")
        page.click("#cancel")
    else:
        page.wait_for_selector("#overlay[open]", timeout=65000)
        expect(page.locator("#timer")).to_have_text("0")
    expect(page.locator("#heading")).to_have_text("Shift report")
    score = page.inner_text("#score")
    page.click("#confirm")
    expect(page.locator("#score")).to_have_text("0")
    page.reload()
    expect(page.locator("#best")).to_have_text(score)
    expect(page.locator("#sound")).to_have_attribute("aria-pressed", "false")
    page.click("#home")
    page.wait_for_selector("#dg-catalog")
    assert not errors, errors
    print("Passed touch shift" if touch else "Passed full mouse and keyboard shift", flush=True)
    page.close()


if __name__ == "__main__":
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"))
        check_loading(browser)
        check(browser, True)
        if "--quick" not in sys.argv:
            check(browser, False)
        browser.close()
