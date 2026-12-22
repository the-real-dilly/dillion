"""Run against the repo served on port 3817, or pass a site origin."""
import json
import os
import shutil
import sys

from playwright.sync_api import expect, sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3817").rstrip("/") + "/dilly-ai/"


def check(page, width):
    def act(key):
        page.locator(f'[data-do="{key}"]:visible').first.click()

    def visit(key):
        if page.is_visible("#menu"):
            act("menu")
        page.click(f'nav a[href="#{key}"]')
        expect(page.locator("nav [aria-current]")).to_have_attribute("href", "#" + key)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), key

    def report():
        expect(page.locator("#sheet pre")).to_be_visible()
        assert page.evaluate("document.querySelector('#sheet').scrollWidth <= document.querySelector('#sheet').clientWidth")
        return page.inner_text("#sheet pre")

    page.goto(BASE, wait_until="domcontentloaded")
    page.click(".enterprise-link")
    page.wait_for_selector(".node")
    assert page.locator(".node").count() == 10
    assert "Media Delivery" in page.inner_text("#detail")
    page.locator("[data-query]").first.click()
    assert "Video Platform owns Playback" in page.inner_text(".answer")
    act("list")
    page.click('[data-node="edge"]')
    act("source")
    assert "Media Delivery" in report()
    act("close")
    act("map")
    act("more")
    act("less")
    visit("twin")
    page.select_option("#degraded", "playback")
    assert "10,000" in page.inner_text("#forecast")
    act("scenario")
    visit("mission")
    act("review")
    visit("incident")
    act("ack")
    page.fill("[name=note]", "Investigating <b>video</b>")
    act("note")
    visit("handoff")
    page.fill("[name=from]", "Dillon")
    page.fill("[name=to]", "Robin")
    page.fill("[name=notes]", "Watch <i>playback</i> until 19:30.")
    act("prepare")
    body = report()
    for part in ["Dillon → Robin", "Approvals · Pending", "10,000", "<b>video</b>", "<i>playback</i>", "Video Platform"]:
        assert part in body, part
    assert page.locator("#sheet pre i").count() == 0
    with page.expect_download() as event:
        act("bundle")
    file = event.value.path()
    ref = json.loads(file.read_text())["ref"]
    assert ref in body
    act("close")
    visit("mission")
    act("approve")
    act("apply")
    visit("incident")
    act("resolve")
    visit("handoff")
    assert page.is_disabled("#accept")
    assert "Needs refresh" in page.inner_text("#content")
    act("prepare")
    assert "Incident · Resolved" in report()
    act("close")
    act("accept")
    act("received")
    assert "Acknowledged" in page.inner_text("#content")
    act("brief")
    assert "READY" in report()
    act("close")
    visit("deals")
    page.select_option("[data-finding='0']", "Escalate")
    act("deal-report")
    assert "Escalate" in report()
    act("close")
    if page.is_visible("#menu"):
        act("menu")
    act("import")
    with page.expect_download() as event:
        act("template")
    sample = json.loads(event.value.path().read_text())
    upload = lambda data: dict(name="sample.json", mimeType="application/json", buffer=json.dumps(data).encode())
    sample["services"][0]["dependsOn"] = ["web"]
    page.set_input_files("#catalog", upload(sample))
    expect(page.locator("#validation")).to_contain_text("circular")
    assert page.is_disabled("#load")
    sample["services"][0].update(dependsOn=[], owner="<i>Owners</i>")
    page.set_input_files("#catalog", upload(sample))
    page.click("#load")
    page.click('[data-node="web"]')
    assert "<i>Owners</i>" in page.inner_text("#detail")
    page.goto(BASE + "#command", wait_until="domcontentloaded")
    page.fill("#prompt", "/handoff")
    page.press("#prompt", "Enter")
    page.wait_for_selector("#shift")
    assert not page.input_value("[name=to]")
    act("open-transfer")
    page.set_input_files("#handoff-file", upload({"format": "invalid"}))
    expect(page.locator("#check")).to_contain_text("valid")
    page.set_input_files("#handoff-file", dict(name="handoff.json", mimeType="application/json", buffer=file.read_bytes()))
    assert ref in report()
    act("receipt")
    act("confirm-file")
    assert "Acknowledged locally by Robin" in report()
    with page.expect_download() as event:
        act("download")
    assert ref in event.value.path().read_text()


if __name__ == "__main__":
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"))
        for width, height in [(1440, 900), (390, 844), (320, 620)]:
            errors = []
            page = browser.new_page(viewport=dict(width=width, height=height), has_touch=width < 600)
            page.set_default_timeout(7000)
            page.on("pageerror", lambda error: errors.append(str(error)))
            check(page, width)
            assert not errors, errors
            print(f"Enterprise passed at {width} × {height}", flush=True)
            page.close()
        browser.close()
