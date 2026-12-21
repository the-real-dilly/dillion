"""Dillion browser smoke tests. Local checkout uses intercepted test data."""
import shutil
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3817").rstrip("/") + "/"
DELI = Path(__file__).resolve().parents[2] / "dilly-deli"


def public(page):
    page.goto(BASE, wait_until="domcontentloaded")
    page.click(".dg-deli")
    page.wait_for_selector(".hero")
    if page.viewport_size["width"] == 320:
        assert not page.locator("#opening").count()
    else:
        page.wait_for_function("document.querySelector('#opening video')?.currentTime>0")
        page.click("#opening button")
        page.wait_for_selector("#opening",state="detached")
    assert page.evaluate("document.body.scrollWidth<=innerWidth")
    page.click('[data-step="1"]')
    page.wait_for_selector(".hero a[href='#post/biscuit-topped-cookies']")
    page.click(".hero-copy .btn")
    page.click(".enlarge")
    page.wait_for_function("document.querySelector('.picture img')?.naturalWidth>500")
    page.keyboard.press("Escape")
    page.click("#top .brand")
    page.click('[data-do="search"]')
    page.fill("#query", "swiss rye")
    page.press("#query", "Enter")
    page.wait_for_selector(".method")
    assert page.locator(".method li").count() == 5
    page.locator(".method input").first.check()
    page.click(".bookmark")
    page.reload()
    page.click("#top .saved")
    page.wait_for_selector(".card")
    assert page.locator(".card").count() == 1
    page.click(".bookmark")
    page.wait_for_selector(".empty")
    for destination in ["recipes", "notes", "photos", "about", "videos"]:
        if page.is_visible("#menu"):
            page.click("#menu")
        page.click(f'#nav a[href="#{destination}"]')
        page.wait_for_selector(f'#nav a[href="#{destination}"][aria-current]', state="attached")
        if destination == "recipes":
            page.click('[data-cat="Soups"]')
            assert page.locator(".card").count() == 1
        if destination == "about":
            page.wait_for_function("document.querySelector('.about img')?.naturalWidth>400")
        assert page.evaluate("document.body.scrollWidth<=innerWidth")
    for i in [0, 1]:
        page.locator(".card-thumb").nth(i).click()
        page.wait_for_function("document.querySelector('video')?.currentTime>0.05")
        assert page.evaluate("document.querySelector('video').textTracks.length") == 1
        page.keyboard.press("Escape")
        page.wait_for_selector("video", state="detached")


def drag_checks(page, width):
    session = page.context.new_cdp_session(page) if width < 600 else None

    def center(locator):
        b = locator.bounding_box()
        return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2

    def drag(key, remove=False, cancel=False):
        if remove:
            source = page.locator(f'[data-name="{key}"] .layer-handle')
        else:
            source = page.locator(f'[data-ingredient="{key}"] .food-photo')
            # On small screens the sandwich and action bar are both sticky.
            source.evaluate("""el => {
                const r = el.getBoundingClientRect();
                const top = innerWidth < 600 ? document.querySelector(".showcase").offsetHeight : 0;
                window.scrollBy(0, r.y + r.height/2 - (top + innerHeight - 80)/2);
            }""")
        x, y = center(source)
        tx, ty = center(page.locator(".viewer" if remove else ".stack"))
        if session:
            def finger(event, points):
                session.send("Input.dispatchTouchEvent", {"type": event, "touchPoints": points})

            finger("touchStart", [{"x": x, "y": y}])
            for f in (0.2, 0.5, 0.8, 1):
                finger("touchMove", [{"x": x + f * (tx - x), "y": y + f * (ty - y)}])
            page.wait_for_selector(".showcase.over-deli")
            finger("touchCancel" if cancel else "touchEnd", [])
        else:
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(tx, ty, steps=5)
            page.wait_for_selector(".showcase.over-deli")
            if cancel:
                page.keyboard.press("Escape")
            page.mouse.up()
        assert not page.locator(".flying-food").count()

    price = page.locator('[data-act="add"]')
    original = price.inner_text()
    drag("turkey", cancel=True)
    assert not page.is_checked('input[value="turkey"]')
    assert price.inner_text() == original
    drag("turkey")
    turkey_price = price.inner_text()
    assert turkey_price != original
    drag("turkey")
    assert price.inner_text() == turkey_price
    assert page.locator('[data-name="turkey"]').count() == 1
    page.click('[data-act="layers"]')
    page.wait_for_function("""() => [...document.querySelectorAll('.stack > div')].every(
        el => el.getAnimations().length === 0)""")
    drag("turkey", remove=True)
    assert not page.is_checked('input[value="turkey"]')
    assert price.inner_text() == original
    page.click('[data-act="layers"]')
    drag("wheat")
    assert page.is_checked('input[value="wheat"]')
    assert not page.is_checked('input[value="sesame"]')
    page.click('[data-act="clear"]')
    assert page.locator(".stack > div").count() == 2
    page.click('[data-act="clear"]')
    assert page.is_checked('input[value="ham"]')
    drag("turkey")
    if session:
        session.detach()



def builder(page, width):
    page.goto(BASE + "dilly-deli/#order")
    page.wait_for_selector(".stack")
    assert not page.locator("#opening").count()
    assert page.evaluate("document.body.scrollWidth<=innerWidth")
    drag_checks(page, width)
    page.click('input[value="pickles"] + span')
    page.click('input[value="onion"] + span')
    page.click('input[value="mustard"] + span')
    page.click('[data-act="more"]')
    page.click('[data-act="layers"]')
    assert page.locator(".stack.spread").count()
    for key in ("wheat", "grain", "turkey", "pickles", "mustard"):
        assert page.locator(f'.stack [data-name="{key}"]').count()
    assert not page.locator('.stack [data-name="onion"]').count()
    if width > 320:
        page.click('[data-act="play"]')
    page.wait_for_function("[...document.querySelectorAll('.stack img')].every(i=>i.naturalWidth>0)")
    page.click('[data-act="add"]')
    assert "Turkey" in page.inner_text(".bag article")
    assert "2 ×" in page.inner_text(".bag article")
    page.reload()
    page.click('[data-act="bag"]')
    page.click('[data-act="edit"]')
    page.click('[data-act="less"]')
    page.click('[data-act="add"]')
    assert "1 ×" in page.inner_text(".bag article")
    page.click('[data-act="remove"]')
    assert "empty" in page.inner_text(".bag")
    assert page.evaluate("document.body.scrollWidth<=innerWidth")


def checkout(page):
    # Exercise Dillion's public client using local fixtures only.
    js = (DELI / "service.js").read_text().replace("connected = false", "connected = true")
    page.route("**/service.js*", lambda route: route.fulfill(body=js, content_type="text/javascript"))
    sent = []
    def kitchen(route):
        req = route.request
        path = req.url.split("/api/")[-1]
        headers = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type"}
        if req.method == "OPTIONS":
            return route.fulfill(headers=headers, status=204)
        if path == "posts":
            return route.fulfill(headers=headers, body=(DELI / "posts.json").read_text(), content_type="application/json")
        if path == "menu":
            return route.fulfill(headers=headers,json=dict(open=True,slots=["2099-11-03 13:00"],address="Test counter",
                                                          revision=2,half=800,whole=1250,extra=150))
        if path in ("orders", "track"):
            if path == "orders":
                sent.append(req.post_data_json)
            return route.fulfill(headers=headers,json=dict(ticket="ABCD1234",status="new" if path=="orders" else "ready",
                                                      pickup="2099-11-03 13:00",total=1400))
        route.abort()
    page.route("https://*.chatgpt.site/api/**", kitchen)
    page.goto(BASE+"dilly-deli/#order")
    page.reload()
    page.wait_for_selector(".notice:has-text('Test counter')")
    page.click('[data-act="add"]')
    page.select_option("[name=pickup]",index=1)
    page.fill("[name=name]", "Test guest")
    page.fill("[name=phone]", "3155550100")
    page.click("#checkout button")
    page.wait_for_selector(".progress:has-text('Received')")
    assert len(sent)==1 and sent[0]["total"]==1400 and sent[0]["revision"]==2
    assert "Test guest" not in page.evaluate("JSON.stringify(localStorage)")
    page.locator('[data-act="track"]').first.click()
    page.wait_for_selector(".progress:has-text('Ready for pickup')")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        for w, h in [(1440, 900), (390, 844), (320, 640)]:
            page = browser.new_page(viewport={"width": w, "height": h}, has_touch=w < 600,
                                    reduced_motion="reduce" if w == 320 else "no-preference")
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.set_default_timeout(12500)
            public(page)
            builder(page,w)
            if BASE.startswith("http://127.0.0.1:"):
                checkout(page)
            assert not errors, errors
            print("Passed at", w, h, flush=True)
            page.close()
        browser.close()
