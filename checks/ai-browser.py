"""Local browser checks with a stub. Pass --live to test the deployed services with sample text."""
import os, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

live = "--live" in sys.argv
origin = "https://ai.anything-co.workers.dev" if live else os.getenv("AI_URL", "http://127.0.0.1:3048")
calls,errors,pending=[],[],[]
config={"available":True,"provider":"Cloudflare Workers AI","model":"Gemma 4"}
def fixture(route):
    if route.request.method=="GET":
        return route.fulfill(json=config)
    data=route.request.post_data_json
    calls.append(data)
    assert data["provider"] == config["provider"]
    assert len(data["messages"])<=12
    text=data["messages"][-1]["content"]
    if text=="unavailable":return route.fulfill(status=429,json={"error":"Out of quota."})
    if text=="waiting":
        pending.append(route)
        return
    route.fulfill(json=dict(config,reply="# Test\nMonday in Athens\n<img src=x onerror=alert(1)>\n- **review** before sending"))

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox"])
    page=b.new_page(viewport={"width":1360,"height":850},permissions=["clipboard-read","clipboard-write"])
    page.on("pageerror",lambda err:errors.append(str(err)))
    page.set_default_timeout(10000)
    if not live: page.route("**/api/ai",fixture)
    def click(name): page.get_by_role("button",name=name,exact=True).click()
    def snap(name):
        page.evaluate("document.fonts.ready")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth && document.getElementById('space').scrollWidth<=document.getElementById('space').clientWidth")
        page.screenshot(path=str(Path(tempfile.gettempdir())/("anything-ai-"+name+".png")))
    assert page.goto(origin+"/").ok
    expect(page.locator("#privacy")).to_contain_text(config["provider"])
    for width in [1360,1024,940,760,390,320]:
        page.set_viewport_size({"width":width,"height":850})
        snap(str(width))
    click("Open sidebar");click("All tools")
    expect(page.get_by_role("button",name="Meeting recap")).to_be_visible()
    click("Close dialog")
    page.keyboard.press("Escape")
    page.set_viewport_size({"width":1280,"height":840})
    click("Summarize")
    click("One paragraph")
    page.locator("#file").set_input_files({"name":"notes.txt","mimeType":"text/plain","buffer":b"The meeting will be held on Monday in Athens. We will decide the schedule."})
    expect(page.locator("#input")).to_have_value("The meeting will be held on Monday in Athens. We will decide the schedule.")
    assert not calls
    click("Send message")
    expect(page.locator(".answer")).to_contain_text("Athens",timeout=45000)
    assert not page.locator(".answer img").count()
    click("Save answer")
    page.reload()
    click("Saved answers")
    page.locator("#content button").first.click()
    expect(page.locator(".answer")).to_have_count(1)
    click("Search chats")
    page.get_by_role("searchbox",name="Search chats").fill("Athens")
    page.locator("#content .row button").first.click()
    def send(text):
        page.locator("#input").fill(text)
        click("Send message")
    send("Which city did we discuss? Give the city only.")
    expect(page.locator(".answer")).to_have_count(2,timeout=45000)
    expect(page.locator(".answer").last).to_contain_text("Athens")
    snap("chat")
    click("Tools")
    page.locator("#content button").filter(has_text="Continue in Freebuff").click()
    assert page.locator("#content a").get_attribute("href")=="https://freebuff.com/chat"
    click("Close dialog")
    click("Switch color theme")
    snap("dark")
    if not live:
        assert len(calls)==2 and len(calls[-1]["messages"])==3
        send("unavailable")
        expect(page.locator("#error")).to_contain_text("Out of quota")
        expect(page.locator("#input")).to_have_value("unavailable")
        send("waiting")
        click("Stop")
        expect(page.locator("#input")).to_have_value("waiting")
        if pending: pending.pop().abort()
        page.locator("#temporary").click()
        send("Temporary message")
        expect(page.locator(".answer")).to_have_count(1)
        assert "Temporary message" not in page.evaluate("JSON.stringify(localStorage)")
        page.reload()
        page.locator("#recent .row button").first.click()
        expect(page.locator(".answer")).to_have_count(2)
        page.goto(origin+"/#plan")
        expect(page.locator("#mode")).to_contain_text("Make a plan")
        page.locator("#recent .icon").click()
        click("Delete chat");click("Delete chat")
        expect(page.locator("#recent .row")).to_have_count(0)
    else:
        assert page.goto("https://office.anything-co.workers.dev/#demo/ai").ok
        expect(page.locator(".ai-privacy")).to_contain_text("Cloudflare Workers AI")
        page.get_by_role("textbox",name="Message Anything AI").fill("Write one short agenda item about planning a community event in Athens. Mention Athens.")
        click("Send")
        expect(page.locator(".ai-answer")).to_contain_text("Athens",timeout=45000)
        click("Save as Doc")
        expect(page.locator("dialog[open] textarea")).to_be_visible()
        page.keyboard.press("Escape")
        page.screenshot(path=str(Path(tempfile.gettempdir())/"office-ai-live.png"))
    assert not errors,errors
    print("Passed", "hosted AI and Office" if live else "local AI", "checks.")
    b.close()
