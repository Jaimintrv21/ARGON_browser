"""Run with Python Playwright and Chromium. Set CHROMIUM to use a system browser."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

source = (Path(__file__).resolve().parents[1] / "src/chrome.js").read_text(encoding="utf8")


def function(name):
    start = source.index("function " + name + "(")
    return source[start:source.index("\n}", start) + 2]


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page()
    page.set_content('<div id="tabs"><div id="liquid"></div></div><button id="outside">Outside</button>')
    page.add_script_tag(content="\n".join(map(function, [
        "mk", "resolveUrl", "refreshTabRows", "renderTabRow"
    ])) + """
    const ST = {activeTabId: 1, settings: {}};
    const visual = () => mk("span"), btn = () => mk("button");
    const isTabProtectedClient = () => false;
    const calls = [];
    window.argon = {navigateTab: (...args) => calls.push(args)};
    function update(ids, title) {
      const rows = document.createDocumentFragment();
      ids.forEach((id, idx) => rows.append(renderTabRow({
        id, title, url: "https://example.org/" + id
      }, idx)));
      refreshTabRows(document.querySelector("#tabs"), document.querySelector("#liquid"), rows);
    }
    update([1, 2], "Before");
    """)
    address = page.locator(".tab-url-sub")
    editor = page.locator(".tab-url-edit")
    row = page.locator(".tab-item.active")
    address.click()
    assert not row.evaluate("el => el.draggable")
    assert editor.evaluate("el => el.selectionStart === 0 && el.selectionEnd === el.value.length")
    page.keyboard.type("new search")
    page.evaluate("update([2, 1, 3], 'After')")
    assert editor.evaluate("el => el === document.activeElement && el.selectionStart === 10")
    editor.dispatch_event("keydown", {"key": "Enter", "isComposing": True})
    assert editor.input_value() == "new search"
    editor.press("Escape")
    assert row.evaluate("el => el.draggable")
    assert row.locator(".title").inner_text() == "After"
    address.click()
    editor.fill("discard")
    page.locator("#outside").click()
    assert page.evaluate("calls") == []
    address.click()
    editor.fill("ગુજરાતી શોધ")
    editor.press("Enter")
    assert page.evaluate("calls") == [[1, page.evaluate("resolveUrl('ગુજરાતી શોધ')")]]
    address.click()
    editor.fill("example.com")
    editor.press("Enter")
    assert page.evaluate("calls[1]") == [1, "https://example.com"]
    address.click()
    page.evaluate("ST.activeTabId = 2; update([1, 2], 'Switch')")
    assert editor.count() == 0 and len(page.evaluate("calls")) == 2
    browser.close()
    print("Sidebar address editing checks passed")
