"""Run against Text Desk with python checks/tools-textdesk.py [origin]."""
import sys
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

origin = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3527"

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    page = browser.new_page(permissions=["clipboard-write","clipboard-read"])
    page.set_default_timeout(5000)
    errors, other_requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda req: other_requests.append(req.url) if not req.url.startswith((origin + "/", "blob:")) else None)
    field, output = page.locator("#text"), page.locator("#result")
    def click(name): page.get_by_role("button",name=name,exact=True).click()
    def switch(name): page.locator("nav").get_by_role("link",name=name,exact=True).click()
    def screen(name):
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth"), name
        page.screenshot(path="/tmp/" + name + ".png", full_page=True)
    for width in (1320, 768, 375, 320):
        page.set_viewport_size({"width":width,"height":880})
        assert page.goto(origin+"/").ok
        page.locator(".ac-theme").select_option("Dark" if width==375 else "Light")
        expect(page.locator("#copy")).to_be_disabled()
        field.fill(" A  B ")
        click("Collapse spaces")
        expect(field).to_have_value(" A B ")
        click("Undo format")
        expect(field).to_have_value(" A  B ")
        click("Redo format")
        expect(field).to_have_value(" A B ")
        field.fill("")
        screen("textdesk-format-"+str(width))
        switch("Transcript")
        page.locator("#file").set_input_files({"name":"notes.srt","mimeType":"text/plain","buffer":b"1\r\n00:00:01,000 --> 00:00:08,000\r\nAlice: Um, Hi!\r\n\r\n2\r\n00:00:08,500 --> 00:00:09,000\r\nBob: Hello."})
        expect(output).to_have_value("Alice: Um, Hi!\nBob: Hello.")
        page.locator("#speakers").check()
        page.locator("#fillers").check()
        expect(output).to_have_value("Hi!\nHello.")
        screen("textdesk-transcript-"+str(width))
        field.fill("WEBVTT\n\n00:01.000 --> 00:06.800\n<v Lee>What time is it?</v>\n\n00:06.800 --> 00:08.000\n<v Viv>It's 10:30.</v>")
        expect(output).to_have_value("What time is it?\nIt's 10:30.")
        click("Use result")
        expect(field).to_have_value("What time is it?\nIt's 10:30.")
        expect(page.locator("#tool-format")).to_be_visible()
        click("Undo format")
        assert field.input_value().startswith("WEBVTT")
        switch("Mask details")
        field.fill("")
        click("Try example")
        page.locator("#terms").fill("Kai, Teams (II)")
        masked = "Contact [TERM 1] at [EMAIL 1] or [PHONE 1].\n\nVisit [LINK 1] for the schedule. Send edits to [EMAIL 1]."
        expect(output).to_have_value(masked)
        screen("textdesk-redact-"+str(width))
        click("Copy result")
        assert page.evaluate("navigator.clipboard.readText()")==masked
        with page.expect_download() as download:
            click("Download .txt")
        assert Path(download.value.path()).read_text()==masked
        page.locator("#emails").uncheck()
        assert "[TERM 1]@example.org" in output.input_value()
        page.locator("#emails").check()
        click("Use result")
        expect(field).to_have_value(masked)
        switch("Prompt builder")
        page.locator("#goal").select_option("actions")
        page.locator("#instructions").fill("Include deadlines.")
        page.locator("#structure").select_option("Markdown table")
        page.locator("#audience").fill("My team")
        assert all(s in output.input_value() for s in ("Extract action items.", "My team", "Markdown table", "Include deadlines.", masked))
        assert "kai@example.org" not in output.input_value()
        screen("textdesk-prompt-"+str(width))
        page.locator("#goal").select_option("custom")
        page.locator("#instructions").fill("")
        expect(page.locator("#copy")).to_be_disabled()
        page.once("dialog", lambda dialog: dialog.accept())
        click("Clear text & history")
        expect(page.locator("#undo")).to_be_disabled()
        expect(field).to_have_value("")
        expect(output).to_have_value("")
        expect(page.locator("#terms")).to_have_value("")
        page.goto(origin+"/#redact")
        page.reload()
        expect(page.locator("#title")).to_have_text("Mask private details.")
    assert not other_requests, other_requests
    assert not errors, errors
    browser.close()
print("Passed format, transcript, mask, prompt, clipboard, download, reset and layout checks.")
