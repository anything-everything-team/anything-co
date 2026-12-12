"""Verify the Office entrance, overview and responsive navigation in a demo session."""
import os
from playwright.sync_api import expect, sync_playwright

origin = os.getenv("OFFICE_TEST_URL", "http://localhost:3000").rstrip("/")
widths = (320, 375, 590, 700, 780, 781, 820, 910, 1024, 1360, 1728)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"), args=["--no-sandbox"])
    page = browser.new_page()
    page.set_default_timeout(7500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def fit(screen):
        page.evaluate("document.fonts.ready")
        for width in widths:
            page.set_viewport_size({"width": width, "height": 765})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (screen, width)
            if screen == "overview":
                expect(page.locator("#menu" if width <= 780 else "#collapse-nav")).to_be_visible()
            if screen == "directory":
                assert page.locator("#office-directory").evaluate("d => d.scrollWidth <= d.clientWidth"), width

    assert page.goto(origin).ok
    expect(page.get_by_role("button", name="Continue with Google")).to_be_enabled()
    expect(page.locator(".landing-scene")).to_be_visible()
    assert page.locator(".landing-scene").evaluate("e => e.naturalWidth > 0")
    fit("landing")
    page.locator("#open-directory").click()
    expect(page.locator("#directory-grid a")).to_have_count(22)
    fit("directory")
    page.locator("#directory-grid [data-tool=overview]").click()
    expect(page.locator("#office-directory")).to_be_hidden()
    expect(page.locator(".metrics .metric")).to_have_count(4)
    fit("overview")
    page.locator("#navigation .group").nth(1).click()
    expect(page.locator("#section-office")).to_be_hidden()
    page.locator("#collapse-nav").click()
    expect(page.locator("#section-office")).to_be_visible()
    page.locator("#collapse-nav").click()
    expect(page.locator("#section-office")).to_be_hidden()
    page.locator("#collapse-nav").click()
    page.reload()
    expect(page.locator("#collapse-nav")).to_have_attribute("aria-expanded", "false")
    expect(page.locator("#navigation a:visible")).to_have_count(22)
    page.set_viewport_size({"width": 375, "height": 765})
    page.locator("#menu").click()
    expect(page.locator("#navigation a[aria-current]")).to_be_focused()
    page.keyboard.press("Escape")
    expect(page.locator("#menu")).to_be_focused()
    tasks = page.locator(".task-tick")
    count = tasks.count()
    assert count > 0
    tasks.first.click()
    expect(tasks).to_have_count(count - 1)
    expect(page.locator(".metric[data-tool=tasks] strong")).to_have_text(str(count - 1))
    page.reload()
    expect(tasks).to_have_count(count - 1)
    page.locator(".hero-ai").click()
    expect(page.locator(".ai-office")).to_be_visible()
    assert not errors, errors
    browser.close()
    print(f"Office design tests passed at {len(widths)} widths, including saved layout and demo task updates.")
