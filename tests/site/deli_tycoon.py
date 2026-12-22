"""Serve the repo root on port 3817 or pass a public origin as argument."""
import json
import os
import shutil
import sys
from playwright.sync_api import sync_playwright, expect

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3817").rstrip("/") + "/"
SAVE = "dilly-deli-tycoon-v1"


def play(browser, width, height):
    errors = []
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=width<600)
    page.set_default_timeout(12000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 and r.request.resource_type in ("script","image","document") else None)
    page.goto(BASE+"#dg-catalog",wait_until="domcontentloaded")
    page.fill("#filter-games","Dilly Deli Tycoon")
    expect(page.locator(".dg-game:visible")).to_have_count(1)
    page.click(".dg-game:visible .dg-shot")
    click = page.tap if width<600 else page.click

    def select(key):
        click(f'nav [data-tab="{key}"]')
        assert page.evaluate("document.body.scrollWidth <= innerWidth && document.querySelector('#panel').scrollWidth <= document.querySelector('#panel').clientWidth+1"), key

    def act(name):
        click(f'button[data-act="{name}"]:visible')

    def saved():
        return json.loads(page.evaluate("(key)=>localStorage.getItem(key)", SAVE))

    expect(page.locator("#serve")).to_be_enabled()
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    click("#serve")
    expect(page.locator("#money")).to_have_text("$162")
    click("[data-buy=oven]")
    expect(page.locator("#money")).to_have_text("$97")
    select("menu")
    click("[data-price='0']")
    click("[data-buy=menu]")
    expect(page.locator("#money")).to_have_text("$7")
    expect(page.locator("#order")).to_have_text("Garden Stack")
    click("#pause")
    clock = page.inner_text("#time")
    page.wait_for_timeout(400)
    assert clock == page.inner_text("#time")
    page.reload()
    expect(page.locator("#modal-title")).to_have_text("On break")
    act("close")
    assert saved()["menu"]==2
    click("#speed")
    click("#speed")
    for i in range(5):
        click("#serve")
    act("claim")
    select("staff")
    click("[data-buy=cook]")
    select("cities")
    assert saved()["level"]["cook"] == 1
    page.wait_for_selector("#catering:visible")
    click("#catering")
    act("accept")
    for i in range(3):
        expect(page.locator("#modal-title")).to_have_text("Sub "+str(i+1)+" of 3")
        steps=page.locator("#recipe span").all_text_contents()
        for ingredient in steps:
            page.get_by_role("button",name=ingredient,exact=True).click()
    expect(page.locator("#modal-title")).to_have_text("Order up!")
    act("close")
    assert saved()["catered"] and saved()["book"]["prizes"] == 180
    assert not page.is_visible("#catering")
    if width>600:
        page.wait_for_selector('[data-act=next]',timeout=35000)
        assert saved()["sold"] >= 10
        act("next")
        assert saved()["day"]==2
        assert not saved()["catered"]
        # Supply a late-game fixture to exercise the final purchase and victory screen.
        save=saved()
        save.update(cities=5, cash=48000, sold=300)
        page.evaluate("([key,s])=>localStorage.setItem(key,JSON.stringify(s))",[SAVE,save])
        # Loading a fresh document avoids the outgoing tab overwriting the fixture on pagehide.
        page.add_init_script("localStorage.setItem("+json.dumps(SAVE)+","+json.dumps(json.dumps(save))+")")
        page.reload()
        act("close")
        select("cities")
        click("[data-buy=city]")
        expect(page.locator("#modal-title")).to_have_text("Coast to coast!")
        act("close")
        assert saved()["cities"] == 6
    click("#settings")
    act("reset")
    act("erase")
    assert saved()["sold"]==0
    expect(page.locator("#money")).to_have_text("$150")
    assert not errors,errors
    print("Deli Tycoon passed at",width,height,flush=True)
    page.close()


if __name__=="__main__":
    with sync_playwright() as driver:
        browser=driver.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"))
        play(browser,390,844)
        if "--quick" not in sys.argv:
            play(browser,1440,900)
        browser.close()
