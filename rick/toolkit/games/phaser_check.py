"""rick-games Phaser smoke check: open the starter in headless Chromium, steer the player over the first coin, report.
stdin {"url", "timeoutMs"} -> stdout one JSON line {ready, scoreBefore, scoreAfter, coinsAfter, canvas:[w,h], errors}."""
import json
import os
import sys

os.environ.setdefault("PLAYWRIGHT_TELEMETRY", "0")

from playwright.sync_api import sync_playwright  # noqa: E402


def main():
    req = json.load(sys.stdin)
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            page = browser.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(req["url"], wait_until="load")
            page.wait_for_function("window.rickGame && window.rickGame.ready", timeout=req.get("timeoutMs", 15000))
            before = page.evaluate("window.rickGame.score")
            page.evaluate("window.rickGame.moveRight(100)")  # player starts at x=80, first coin at x=180
            page.wait_for_function("window.rickGame.score > 0", timeout=5000)
            out = {
                "ready": True,
                "scoreBefore": before,
                "scoreAfter": page.evaluate("window.rickGame.score"),
                "coinsAfter": page.evaluate("window.rickGame.coins"),
                "canvas": page.evaluate("[document.querySelector('canvas').width, document.querySelector('canvas').height]"),
                "errors": errors,
            }
        finally:
            browser.close()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
