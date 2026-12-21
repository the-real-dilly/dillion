"""Browser smoke tests. Serve the repository on port 3817. GitHub writes are intercepted locally."""
import base64
import json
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


def editor(page):
    catalog = json.loads((DELI / "posts.json").read_text())
    calls = []
    updates = []
    # Reject any request outside the editor's narrowly scoped mock GitHub endpoints.
    def api(route):
        req = route.request
        endpoint = req.url.split("/dillion/")[-1].split("?")[0]
        calls.append(endpoint)
        if endpoint == "git/ref/heads/main":
            return route.fulfill(json={"object": {"sha": "parent"}})
        if endpoint == "git/commits/parent":
            return route.fulfill(json={"tree": {"sha": "tree"}})
        if endpoint == "contents/dilly-deli/posts.json":
            raw = json.dumps(catalog).encode()
            return route.fulfill(json={"content": base64.b64encode(raw).decode()})
        if endpoint == "git/blobs":
            assert req.post_data_json["encoding"] == "base64"
            return route.fulfill(json={"sha": "file"})
        if endpoint == "git/trees":
            tree = req.post_data_json["tree"]
            assert tree[-1]["path"] == "dilly-deli/posts.json"
            updates.append(json.loads(tree[-1]["content"]))
            return route.fulfill(json={"sha": "newtree"})
        if endpoint == "git/commits":
            assert req.post_data_json["parents"] == ["parent"]
            return route.fulfill(json={"sha": "newcommit"})
        if endpoint == "git/refs/heads/main":
            assert req.method == "PATCH" and req.post_data_json["force"] is False
            catalog[:] = updates[-1]
            return route.fulfill(json={})
        route.abort()

    page.route("https://api.github.com/**", api)
    page.goto(BASE + "dilly-deli/kitchen/")
    page.wait_for_selector("#edit")
    page.select_option("#kind", "video")
    page.fill("#title", "Test <b>title</b>")
    page.fill("#description", "Test cooking clip")
    page.reload()
    page.get_by_text("Restore draft").click()
    assert page.input_value("#kind") == "video"
    page.click("#preview")
    assert "Choose a video" in page.inner_text("#feedback")
    page.set_input_files("#photo", str(DELI / "media/italian.webp"))
    page.set_input_files("#movie", str(DELI / "media/pickles.mp4"))
    page.click("#preview")
    page.wait_for_selector("#review video")
    assert not page.locator("#review h2 b").count()
    page.keyboard.press("Escape")

    def confirm(action):
        page.click(action)
        page.fill("#key", "github_pat_" + "mock_value")
        page.click("#commit")

    confirm("#publish")
    page.wait_for_selector("#feedback a")
    assert calls.count("git/blobs") == 2
    assert catalog[0]["video"].endswith(".mp4") and catalog[0]["image"].endswith(".webp")
    assert "mock_value" not in page.evaluate("JSON.stringify(localStorage)")
    page.fill("#title", "Revised clip")
    confirm("#publish")
    page.wait_for_selector("#feedback a")
    assert catalog[0]["title"] == "Revised clip"
    assert calls.count("git/blobs") == 2
    confirm("#remove")
    page.wait_for_selector("#feedback a")
    assert catalog[0]["title"] != "Revised clip"
    page.locator("#list button").first.click()
    catalog[0]["title"] = "A newer edit"
    confirm("#publish")
    page.wait_for_selector('#progress:has-text("changed on GitHub")')
    assert len(updates) == 3
    assert page.evaluate("document.body.scrollWidth<=innerWidth")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        for w, h in [(1440, 900), (390, 844), (320, 640)]:
            page = browser.new_page(viewport={"width": w, "height": h}, has_touch=w < 600,
                                    reduced_motion="reduce" if w == 320 else "no-preference")
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.set_default_timeout(18000)
            public(page)
            # Only run the fake publish flow on a local copy of the editor.
            if BASE.startswith("http://127.0.0.1:"):
                editor(page)
            assert not errors, errors
            print("Passed at", w, h, flush=True)
            page.close()
        browser.close()
