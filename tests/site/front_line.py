"""Launch the site on :3817, then run python tests/site/front_line.py [site URL]."""
import os
import shutil
import sys
from playwright.sync_api import sync_playwright, expect

base = (sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3817').rstrip('/')+'/'
setup = """
const ActualWorker=window.Worker;
window.Worker=class extends ActualWorker{
 constructor(...args){
 super(...args);
 this.addEventListener('message',e=>{if(e.data.state)window.received=e.data.state})
 }
}
window.pad={index:1,mapping:'standard',connected:true,axes:[0,0,0,0],
 buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
Object.defineProperty(navigator,'getGamepads',{value:()=>window.linked?[window.pad]:[]})
"""
def check(browser, mobile):
    page=browser.new_page(viewport={"width":390 if mobile else 915,"height":844 if mobile else 555},
                          has_touch=mobile,reduced_motion='reduce')
    page.set_default_timeout(45000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script(setup)
    page.goto(base,wait_until='domcontentloaded')
    page.wait_for_selector('#hero-play[href="fpv-front-line/"]')
    page.click('#hero-play')
    page.wait_for_selector('#launch:enabled')
    assert page.evaluate('document.body.scrollWidth<=innerWidth')
    page.click('#help')
    page.click('#choices button:first-child')
    def pad_press(i):
        page.evaluate('i=>pad.buttons[i].pressed=true',i)
        page.evaluate('()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(0))))')
        page.evaluate('i=>pad.buttons[i].pressed=false',i)
    if mobile:
        page.tap('#launch')
        page.wait_for_selector('#hud')
        page.tap('#change')
        page.wait_for_selector('#message:not(:empty)')
        stick=page.locator('#left').bounding_box()
        page.mouse.move(stick['x']+stick['width']/2,stick['y']+3)
        page.mouse.down()
        page.wait_for_function('received.players.solo.drone.z < 132')
        page.mouse.up()
        page.tap('#pause')
        expect(page.locator('#title')).to_have_text("Paused",timeout=16000)
    else:
        page.click('#campaign')
        page.evaluate('linked=true')
        page.wait_for_selector('#padStatus.ready')
        pad_press(0)
        page.wait_for_selector('#hud')
        page.evaluate('pad.axes[1]=-1')
        page.wait_for_function('received.players.solo.drone.z < 128')
        page.evaluate('pad.axes[1]=0')
        print('Controller launch + flight passed',flush=True)
        pad_press(4)
        page.wait_for_selector('#chart')
        page.click('#choices button:nth-child(3)')
        page.wait_for_function('received.teams[0].order===2')
        pad_press(3)
        page.wait_for_function('!received.players.solo.drone')
        page.keyboard.press('e')
        page.wait_for_function("received.players.solo.car === 'rover'")
        print('Map, orders, switch, truck passed',flush=True)
        page.evaluate('linked=false')
        page.wait_for_selector('#panel[open]')
        assert page.inner_text('#title').lower()=='controller lost'
        page.wait_for_function("""()=>JSON.parse(localStorage.getItem('front-line-v1:campaign'))?.players.solo.car==='rover'""")
        page.click('#choices button:last-child')
        page.wait_for_selector('#launch:enabled')
        assert 'resume' in page.inner_text('#launch').lower()
        page.click('#launch')
        page.wait_for_selector('#hud')
        page.wait_for_function("received.players.solo.car === 'rover'")
        page.keyboard.press('Escape')
        page.wait_for_selector('#panel[open]')
    page.click('#choices button:last-child')
    page.wait_for_selector('#home')
    assert not errors,errors
    print('Touch passed' if mobile else 'Disconnect and campaign resume passed',flush=True)
    page.close()

with sync_playwright() as driver:
    browser=driver.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),
                                   args=['--enable-unsafe-swiftshader'])
    check(browser,False)
    check(browser,True)
    browser.close()
