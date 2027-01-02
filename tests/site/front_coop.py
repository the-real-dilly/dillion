"""Browser-to-host smoke test. Use a disposable host with FRONT_KEY set in the environment."""
import os
import shutil
from playwright.sync_api import sync_playwright

base=os.getenv('FRONT_ORIGIN','http://127.0.0.1:8411')
with sync_playwright() as driver:
    browser=driver.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':800,'height':480})
    page.set_default_timeout(40000)
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.goto(base+'/fpv-front-line/?coop')
    page.click('#online')
    page.fill('#key',os.environ['FRONT_KEY'])
    page.click('#choices button:first-child')
    page.wait_for_selector('#hud')
    page.keyboard.press('m')
    page.wait_for_selector('#chart')
    page.click('#choices button:nth-child(2)')
    page.keyboard.press('Tab')
    page.wait_for_selector('#use:not([hidden])',state='attached')
    page.keyboard.press('e')
    page.wait_for_selector('#use:text-is("Exit")',state='attached')
    page.reload()
    page.click('#online')
    page.wait_for_selector('#hud')
    page.wait_for_selector('#use:text-is("Exit")',state='attached')
    assert not errors,errors
    browser.close()
    print('Co-op joined, order accepted, switched to rover and reconnected')
