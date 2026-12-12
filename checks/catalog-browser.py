from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import os
base=os.getenv("CATALOG_TEST_URL","http://127.0.0.1:3067")
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium",args=["--no-sandbox"])
    page=browser.new_page(viewport={"width":1280,"height":880})
    errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    page.set_default_timeout(3000)
    def snap(name):
        page.evaluate("document.fonts.ready")
        page.screenshot(path=f"/tmp/catalog-{name}.png")
    def overflow():
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),page.evaluate("[innerWidth,...Array.from(document.querySelectorAll('*')).filter(e=>e.getBoundingClientRect().right>innerWidth).map(e=>e.className)]")
    assert page.goto(base+"/").ok
    assert page.evaluate("Array.from(document.images).every(i=>i.complete && i.naturalWidth>0)")
    snap("home")
    expect(page.get_by_role('link',name='Open Anything AI',exact=True)).to_have_attribute("href","https://ai.anything-co.workers.dev/")
    expect(page.get_by_role('link',name='Open Anything Co Office',exact=True)).to_have_attribute("href","https://office.anything-co.workers.dev/")
    expect(page.get_by_role('link',name='Try Office AI',exact=True)).to_have_attribute("href","https://office.anything-co.workers.dev/#demo/ai")
    for width in [1440,1024,900,822,720,700,560,390,375,320]:
        page.set_viewport_size({"width":width,"height":840})
        overflow()
        if width in [320,390,822]:snap(f"home-{width}")
    page.locator(".ac-theme").select_option("Dark")
    page.reload()
    snap("dark")
    page.keyboard.press("/")
    expect(page.locator("#product-search")).to_be_focused()
    page.keyboard.type("mask transcript")
    expect(page.locator(".product:visible")).to_have_count(1)
    expect(page.get_by_role("link",name="Mask text")).to_have_attribute("href","https://textdesk.anything-co.workers.dev/#redact")
    page.get_by_role("button",name="Favorite Text Desk",exact=True).click()
    page.locator("#clear-filters").click()
    page.reload()
    page.get_by_role("button",name="Favorites",exact=True).click()
    expect(page.locator(".product:visible")).to_have_count(1)
    page.get_by_role("button",name="Favorite Text Desk",exact=True).click()
    expect(page.locator(".product:visible")).to_have_count(0)
    page.locator("#clear-filters").click()
    page.get_by_role("button",name="AI & writing",exact=True).click()
    expect(page.locator(".product:visible")).to_have_count(3)
    page.locator(".ac-theme").select_option("Light")
    assert page.goto(base+"/roadmaps").ok
    page.locator("summary").first.click()
    overflow()
    assert page.goto(base+"/dashboard").ok
    page.wait_for_selector(".launchpad")
    overflow()
    snap("dashboard-phone")
    page.set_viewport_size({"width":1280,"height":880})
    snap("dashboard")
    assert page.goto(base+"/dashboard?office="+"e"*64).ok
    expect(page.locator(".launchpad")).to_have_count(0)
    expect(page.locator("h1")).to_contain_text("Open Anything Co Office")
    page.route("**/api/dashboard/session", lambda route:route.fulfill(json={"signedIn":True}))
    page.route("**/api/dashboard/bookmarks", lambda route:route.fulfill(json=[
       {"label":"New business idea","collection":"Projects","id":"fake1","url":"https://example.org/","pinned":False},
       {"label":"Client contact","collection":"Referral","id":"fake2","url":"https://example.com/","pinned":True}]))
    assert page.goto(base+"/dashboard").ok
    expect(page.locator("#library")).to_be_visible()
    expect(page.locator(".bookmark-row:visible")).to_have_count(2)
    page.locator("#bookmark-filter").fill("referral")
    expect(page.locator(".bookmark-row:visible")).to_have_count(1)
    expect(page.locator(".bookmark-row:visible")).to_contain_text("Client contact")
    page.locator("#bookmark-filter").fill("unknown")
    expect(page.locator("#bookmark-count")).to_contain_text("No matching")
    page.locator("#bookmark-filter").fill("")
    for width in [1280,820,375,320]:
        page.set_viewport_size({"width":width,"height":840})
        overflow()
    assert not errors,errors
    print("Verified 320–1440px, light/dark, directory shortcuts, search, local favorites, archive, dashboard, Office sign-in page and bookmark filtering.")
