import json, os, subprocess, sys, time, signal

REPO = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.join(REPO, "game")
SHOTS = os.path.join(REPO, "screenshots")
CHROME = os.path.expanduser("~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome")
PORT = "8971"

server = subprocess.Popen(
    [sys.executable, "-m", "http.server", PORT, "--bind", "127.0.0.1"],
    cwd=GAME, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
)
time.sleep(1)

from playwright.sync_api import sync_playwright

shots = json.load(open(os.path.join(REPO, "shots.json")))
os.makedirs(SHOTS, exist_ok=True)
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 1280, "height": 720})
    page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("requestfailed", lambda r: errors.append(f"requestfailed: {r.url} {r.failure}"))
    for shot in shots:
        page.goto(f"http://127.0.0.1:{PORT}/{shot['query']}")
        page.wait_for_timeout(700)
        path = os.path.join(SHOTS, shot["name"])
        page.screenshot(path=path, type="jpeg", quality=84)
        size = os.path.getsize(path)
        print(f"{shot['name']}: {size} bytes {'OK' if size <= 262144 else 'OVER 256KiB!'}")
    # Smoke test real play: title -> aim -> charge -> cast -> waiting.
    page.goto(f"http://127.0.0.1:{PORT}/?seed=11")
    page.wait_for_timeout(500)
    page.keyboard.press("Space")
    page.wait_for_timeout(300)
    page.keyboard.down("Space")
    page.wait_for_timeout(650)
    page.keyboard.up("Space")
    page.wait_for_timeout(2200)
    page.screenshot(path="/tmp/fishing-smoke.jpg", type="jpeg", quality=80)
    print("smoke screenshot saved")
    browser.close()

server.send_signal(signal.SIGTERM)
print("ERRORS:" if errors else "NO PAGE ERRORS")
for e in errors:
    print(" ", e)
