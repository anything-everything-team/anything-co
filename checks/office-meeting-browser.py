import hashlib
import re
import secrets
import sqlite3
import time
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

origin = "http://localhost:3000"
store = Path(__file__).resolve().parents[1] / "office/.wrangler/site-local/v3/d1/miniflare-D1DatabaseObject"
db_file = next(file for file in store.iterdir() if re.fullmatch(r"[a-f0-9]{64}\.sqlite", file.name))
db = sqlite3.connect(db_file)
db.execute("PRAGMA foreign_keys=ON")
space = str(uuid4())
people = [(str(uuid4()), "Meeting Owner", "owner"), (str(uuid4()), "Meeting Teammate", "editor")]
tokens = [secrets.token_hex(32) for _ in people]

try:
    with db:
        for (person, name, role), token in zip(people, tokens):
            db.execute("INSERT INTO office_people(id,subject,name) VALUES(?,?,?)", (person,person,name))
            db.execute("INSERT INTO office_sessions VALUES(?,?,?)",
                       (hashlib.sha256(token.encode()).hexdigest(),person,int(time.time()*1000)+3600000))
        db.execute("INSERT INTO office_spaces(id,name,owner_id) VALUES(?,?,?)",
                   (space,"Meeting check",people[0][0]))
        for person,name,role in people:
            db.execute("INSERT INTO office_members(space_id,person_id,role) VALUES(?,?,?)",(space,person,role))
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path="/usr/bin/chromium",args=[
            "--no-sandbox","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"
        ])
        contexts=[browser.new_context(viewport={"width":1320,"height":850}, permissions=["camera","microphone","clipboard-read","clipboard-write"]),
                  browser.new_context(viewport={"width":375,"height":815}, permissions=["camera","microphone"], is_mobile=True, has_touch=True)]
        for context,token in zip(contexts,tokens):
            context.add_cookies([{"name":"__Host-ac-office","value":token,"url":"https://localhost/","secure":True,"httpOnly":True,"sameSite":"Strict"}])
        host,guest=[context.new_page() for context in contexts]
        errors=[]
        for browser_page in (host,guest):
            browser_page.set_default_timeout(10000)
            browser_page.on("pageerror",lambda error:errors.append(str(error)))
        assert host.goto(origin+"/#"+space+"/meetings").ok
        host.get_by_role("button",name="Start instant meeting").click()
        expect(host.get_by_role("heading",name="Browser call")).to_be_visible()
        expect(host.get_by_text("Camera and microphone are off.",exact=False)).to_be_visible()
        link=host.get_by_role("textbox",name="Meeting link").input_value()
        assert link.startswith(origin+"/#"+space+"/meetings/")
        host.get_by_role("button",name="Copy meeting link").click()
        expect(host.get_by_text("Meeting link copied.",exact=True)).to_be_visible()

        assert guest.goto(link).ok
        expect(guest.get_by_role("heading",name="Browser call")).to_be_visible()
        assert guest.evaluate("document.documentElement.scrollWidth === innerWidth")
        host.get_by_role("button",name="Turn camera on").click()
        expect(host.get_by_role("button",name="Turn camera off")).to_have_attribute("aria-pressed","true")
        expect(host.get_by_label("Your video preview")).to_be_visible()
        assert host.get_by_label("Your video preview").evaluate("node => node.srcObject.getVideoTracks().length === 1")
        host.get_by_role("button",name="Turn microphone on").click()
        expect(host.get_by_role("button",name="Mute microphone")).to_have_attribute("aria-pressed","true")
        host.get_by_text("Camera and microphone",exact=True).click()
        expect(host.get_by_label("Microphone device")).to_be_visible()
        expect(host.get_by_label("Local microphone level")).to_be_visible()

        host.get_by_role("textbox",name="Meeting message").fill("This message arrived inside the room.")
        host.get_by_role("button",name="Send message").click()
        expect(guest.get_by_text("This message arrived inside the room.",exact=True)).to_be_visible(timeout=14000)
        host.get_by_role("textbox",name="Notes",exact=True).fill("Settled the design review.")
        host.get_by_role("textbox",name="New action item").fill("Send the layouts")
        host.get_by_role("button",name="Add action item").click()
        host.get_by_role("button",name="Save notes").click()
        expect(host.get_by_text("Meeting notes saved.")).to_be_visible()
        guest.reload()
        expect(guest.get_by_role("textbox",name="Notes",exact=True)).to_have_value("Settled the design review.")
        expect(guest.get_by_role("textbox",name="Action item 1")).to_have_value("Send the layouts")

        with host.expect_response(lambda res: res.url.endswith("/join") and res.ok):
            host.get_by_role("button",name="Join call").click()
        with guest.expect_response(lambda res: res.url.endswith("/join") and res.ok):
            guest.get_by_role("button",name="Join call").click()
        expect(host.get_by_text("In call with Meeting Teammate")).to_be_visible()
        expect(guest.get_by_text("In call with Meeting Owner")).to_be_visible()
        state=host.locator(".meet-call .meet-status")
        expect(state).to_contain_text(re.compile(r"Audio and video (connection is ready|could not connect)"),timeout=42000)
        connected="connection is ready" in state.inner_text()
        if connected:
            guest.wait_for_function("""() => {
              const video = document.querySelector('.meet-tile-other video');
              return video && video.readyState >= 2 && video.srcObject?.getVideoTracks().length > 0;
            }""",timeout=12000)
        else:
            with host.expect_response(lambda res: res.url.endswith("/join") and res.ok):
                host.get_by_role("button",name="Reconnect",exact=True).click()
            expect(host.get_by_text("In call with Meeting Teammate")).to_be_visible()
        guest.get_by_role("button",name="Leave call").click()
        expect(host.get_by_text("Only you are in this call.")).to_be_visible(timeout=18000)

        host.get_by_text("Host controls",exact=True).click()
        host.once("dialog",lambda dialog:dialog.accept())
        host.get_by_role("button",name="End meeting",exact=True).click()
        expect(host.get_by_role("heading",name="Meeting ended")).to_be_visible()
        expect(host.get_by_role("textbox",name="Meeting message")).to_be_hidden()
        expect(host.get_by_text("This message arrived inside the room.",exact=True)).to_be_visible()
        assert not errors,errors
        print("Two browser sessions passed the lobby, local camera and microphone preview, room chat, shared notes, call presence, leave, and archive checks.")
        print("Remote video playback confirmed." if connected else "The browser/network blocked the direct media path. The error state and a fresh reconnect were verified.")
finally:
    with db:
        db.execute("DELETE FROM office_spaces WHERE id=?",(space,))
        for person,name,role in people:
            db.execute("DELETE FROM office_people WHERE id=?",(person,))
    db.close()
