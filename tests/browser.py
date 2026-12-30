"""Offline browser smoke tests. Run from the root after installing Playwright."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1] / "public"
URL = "https://test.invalid/audiobook-finder-web/"
CSV = b"""Title,Author,Exclusive Shelf,My Review,Private Notes
Frankenstein,Mary Shelley,to-read,"two
lines",fictional-private-note
<img src=x onerror=alert(1)>,Writer,read,x,y
Hidden Title,Writer,currently-reading,x,y
"""

def smoke(engine):
    browser = engine.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.set_default_timeout(5000)
    requests, errors = [], []

    def route(request):
        url = request.request.url
        requests.append(url)
        if url.startswith(URL):
            file = ROOT / (urlsplit(url[len(URL):]).path or "index.html")
            if file.is_file():
                return request.fulfill(path=file)
        errors.append("Unexpected external request")
        request.abort()

    page.route("**/*", route)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.goto(URL)
    q = page.locator
    expect(q(".play").first).to_be_visible()
    expect(q(".row")).to_have_count(6)
    for width in [320, 375, 390, 520, 768, 1024, 1440]:
        page.set_viewport_size({"width": width, "height": 900})
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        assert page.evaluate("Array.from(document.querySelectorAll('.row')).every(e => e.scrollWidth <= e.clientWidth)")
    page.set_viewport_size({"width": 390, "height": 844})
    page.evaluate("document.fonts.ready")
    requests.clear()
    q(".hero [data-open=importer]").click()
    q("#file").set_input_files({"name": "bad.csv", "mimeType": "text/csv", "buffer": b"not a library"})
    expect(q("#importer .error")).to_contain_text("Goodreads")
    q("#file").set_input_files({"name": "library.csv", "mimeType": "text/csv", "buffer": CSV})
    expect(q("#shelfTitle")).to_have_text("Your shelf")
    expect(q(".row")).to_have_count(1)
    expect(q(".row h3")).to_have_text("Frankenstein")
    assert page.evaluate("localStorage.length") == 0
    assert "librivox.org/frankenstein" in q(".play").get_attribute("href")
    assert "Frankenstein%20Mary%20Shelley/audiobooks" in q(".spotify").get_attribute("href")
    q(".libby").click()
    q("#librarySearch").fill("san diego")
    q("#choices button").click()
    q("#done").click()
    expect(q("#catalogs a")).to_have_count(1)
    assert q("#catalogs a").get_attribute("href").startswith("https://sdcl.overdrive.com/search?mediaTypes=audiobook")
    page.keyboard.press("Escape")
    q("#choose").click()
    q("#librarySearch").fill("https://libbyapp.com/library/nypl")
    q("#choices button").click()
    q("#done").click()
    q(".libby").click()
    expect(q("#catalogs a")).to_have_count(2)
    page.keyboard.press("Escape")
    q(".status select").select_option("1")
    q("#remember").check()
    stored = page.evaluate("JSON.stringify(localStorage)")
    assert "Frankenstein" in stored
    assert all(value not in stored for value in ["fictional-private-note", "lines", "Hidden Title"])
    q("[data-shelf=read]").click()
    expect(q(".identity img")).to_have_count(0)
    expect(q(".identity h3")).to_contain_text("<img")
    assert not requests, requests
    page.reload()
    expect(q(".status select")).to_have_value("1")
    expect(q("#libraryName")).to_have_text("2 libraries")
    q("#remember").uncheck()
    assert page.evaluate("localStorage.length") == 0
    page.reload()
    expect(q("#shelfTitle")).to_have_text("Sample shelf")
    q(".hero [data-open=pasteBox]").click()
    q("#titles").fill("Pride and Prejudice by Jane Austen\n" + "\n".join("Title " + str(n) for n in range(60)))
    q("#pasteAdd").click()
    expect(q(".row")).to_have_count(40)
    q("#next").click()
    expect(q(".row")).to_have_count(21)
    q("#filterBy").select_option("free")
    expect(q(".row")).to_have_count(1)
    q("#search").fill("No such title")
    expect(q("#empty")).to_be_visible()
    q("#reset").click()
    q("#remember").check()
    q("#savedActions [data-open=clearBox]").click()
    q("#clear").click()
    expect(q("#shelfTitle")).to_have_text("Sample shelf")
    assert page.evaluate("localStorage.length") == 0
    assert not errors, errors
    browser.close()
    print(engine.name, "passed")

if __name__ == "__main__":
    with sync_playwright() as playwright:
        smoke(playwright.chromium)
        smoke(playwright.webkit)
