"""Run locally with Python, Playwright and Chromium. All AI and auth responses are fixtures."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import expect, sync_playwright
from tempfile import gettempdir
import os
import re

site = Path(__file__).resolve().parents[1] / "office" / "public"
class Server(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

server = ThreadingHTTPServer(("127.0.0.1",0),partial(Server,directory=site))
Thread(target=server.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%s/" % server.server_port
provider = {"available":True, "provider":"Cloudflare Workers AI", "model":"test"}
posts, errors, pending = [], [], []
sample = "## Agenda\n**Review** the first design.\n\n- Get feedback\n- Check details\n<img src=x onerror=alert(1)>"
def answer(route):
    if route.request.method=="GET":
        return route.fulfill(json=provider)
    data=route.request.post_data_json
    posts.append(data)
    assert sorted(data)==["messages","provider"] and data["provider"]==provider["provider"]
    assert len(data["messages"]) <= 12
    assert sum(len(msg["content"]) for msg in data["messages"]) <= 12000
    if data["messages"][-1]["content"]=="Stop me":
        pending.append(route)
        return
    if data["messages"][-1]["content"]=="Fail me":
        return route.fulfill(json={"error":"Limit reached."},status=429)
    route.fulfill(json={**provider,"reply":sample})

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox"])
    for width in (1320,390,320):
        page=browser.new_page(viewport={"width":width,"height":860},has_touch=width<780,is_mobile=width<780)
        page.set_default_timeout(4500)
        page.on("pageerror",lambda err: errors.append(str(err)))
        page.route("**/api/session", lambda r:r.fulfill(json={"person":None}))
        page.route("**/api/ai",answer)
        page.context.route("https://freebuff.com/**", lambda r:r.fulfill(body="Handoff example"))
        def click(name):
            page.get_by_role("button",name=name,exact=True).click()
        def screen(label):
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(label,width)
            if os.environ.get("SCREENSHOTS"):
                page.screenshot(path=f"{gettempdir()}/office-ai-{width}-{label}.png",full_page=True)
            assert not errors, errors
        page.goto(base+"#demo/overview")
        page.get_by_role("link",name="Ask AI").click()
        expect(page.locator(".ai-privacy")).to_contain_text(provider["provider"])
        screen("home")
        prompt=page.get_by_role("textbox",name="Message Anything AI")
        count=len(posts)
        click("Plan my week")
        preview=page.get_by_role("textbox",name="Review text")
        expect(preview).to_have_value(re.compile("Review the first design"))
        assert "Publish the launch" not in preview.input_value()
        preview.fill("Only this selected text")
        click("Add text")
        assert "Only this selected text" in prompt.input_value()
        assert len(posts)==count
        click("Send")
        expect(page.locator(".ai-answer")).to_be_visible()
        assert "Only this selected text" in posts[-1]["messages"][0]["content"]
        assert "Review the first design" not in posts[-1]["messages"][0]["content"]
        expect(page.locator(".ai-answer img")).to_have_count(0)
        screen("chat")
        prompt.fill("shorten this")
        click("Send")
        expect(page.locator(".ai-answer")).to_have_count(2)
        assert len(posts[-1]["messages"])==3
        if width!=1320:
            page.close()
            continue
        first=page.locator(".ai-answer").first
        first.get_by_role("button",name="Save as Doc").click()
        page.get_by_label("Title",exact=True).fill("New design notes")
        click("Create document")
        expect(first.get_by_text("Open document")).to_be_visible()
        first.get_by_role("button",name="Create task").click()
        page.get_by_label("Title",exact=True).fill("Design action")
        page.get_by_role("dialog").get_by_role("button",name="Create task").click()
        expect(first.get_by_text("Open task")).to_be_visible()
        data=page.evaluate('JSON.parse(localStorage["ac.office.demo.v1"])')
        doc=next(d for d in data if d["title"]=="New design notes")
        assert "&lt;img" in doc["data"]["html"]
        assert any(d["title"]=="Design action" and d["kind"]=="task" for d in data)
        prompt.fill("x"*12001)
        expect(page.get_by_role("button",name="Send",exact=True)).to_be_disabled()
        prompt.fill("Fail me")
        click("Send")
        expect(page.get_by_text("Limit reached.")).to_be_visible()
        assert prompt.input_value()=="Fail me"
        prompt.fill("Stop me")
        click("Send")
        click("Stop")
        expect(prompt).to_have_value("Stop me")
        if pending: pending.pop().abort()
        page.once("dialog", lambda d: d.accept())
        click("New chat")
        expect(page.locator(".ai-log article")).to_have_count(0)
        prompt.fill("Copy only this")
        count=len(posts)
        with page.context.expect_page() as new:
            click("Copy prompt & open Freebuff")
        new.value.wait_for_load_state()
        assert new.value.url=="https://freebuff.com/chat"
        new.value.close()
        assert len(posts)==count
        page.goto(base+"#demo/docs/"+doc["id"])
        page.locator(".ao-doc-page").fill("Example document")
        click("Ask AI")
        expect(prompt).to_have_value(re.compile("Example document"))
        click("Send")
        click("Append to document")
        expect(page.locator(".ao-doc-page")).to_contain_text("Get feedback")
        expect(page.locator(".ao-doc-page img")).to_have_count(0)
        expect(page.locator(".ao-editor-state")).to_have_text("All changes saved")
        page.goto(base+"#demo/meetings/sample-meeting")
        notes=page.get_by_role("textbox",name="Notes",exact=True)
        notes.fill("Shared the team plan.")
        click("Ask AI")
        expect(prompt).to_have_value(re.compile("Shared the team plan"))
        click("Send")
        click("Append to notes")
        expect(notes).to_have_value(re.compile("Get feedback"))
        click("Save notes")
        expect(page.get_by_text("Meeting notes saved.")).to_be_visible()
        page.goto(base+"#demo/my-work")
        click("Plan with AI")
        expect(preview).to_have_value(re.compile("Review the first design"))
        page.keyboard.press("Escape")
        page.keyboard.press("Escape")
        page.keyboard.press("Control+k")
        page.get_by_role("searchbox",name="Search workspace").fill("assistant")
        page.locator("#search-results a",has_text="Anything AI").first.click()
        click("Add workspace text")
        for choice,expected in [("week","Studio launch"),("project","Publish the launch"),("meeting","Shared the team plan"),("docs","Example document")]:
            page.get_by_label("Source",exact=True).select_option(choice)
            expect(preview).to_have_value(re.compile(expected))
        click("Cancel")
        assert not errors, errors
        page.close()
    browser.close()
server.shutdown()
print("Office AI demo checks passed on desktop and mobile.")
