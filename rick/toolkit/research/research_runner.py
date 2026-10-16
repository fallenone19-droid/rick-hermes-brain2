"""rick-research engine: Playwright + headless Chromium, READ ONLY. It loads one page and returns text and links.
It never clicks, types, submits forms or logs in. stdin {"url", "timeoutMs", "maxChars"} -> stdout one JSON line."""
import json
import os
import sys

os.environ.setdefault("PLAYWRIGHT_TELEMETRY", "0")

from playwright.sync_api import sync_playwright  # noqa: E402


def main():
    req = json.load(sys.stdin)
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            ctx = browser.new_context(java_script_enabled=True, accept_downloads=False)
            page = ctx.new_page()
            resp = page.goto(req["url"], timeout=req.get("timeoutMs", 20000), wait_until="load")
            text = page.inner_text("body")
            links = page.eval_on_selector_all("a[href]", "els => els.map(e => e.href)")
            out = {
                "url": page.url,
                "status": resp.status if resp else 0,
                "title": page.title(),
                "text": text[: req.get("maxChars", 20000)],
                "links": links[:50],
            }
        finally:
            browser.close()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
