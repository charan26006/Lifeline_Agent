import os
import pathlib
import sys

os.environ.setdefault(
    "PLAYWRIGHT_BROWSERS_PATH",
    str(pathlib.Path(__file__).resolve().parent / ".playwright"),
)

from playwright.sync_api import sync_playwright


def run():
    blood = sys.argv[1] if len(sys.argv) > 1 else "B+"
    product = sys.argv[2] if len(sys.argv) > 2 else "plasma"

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=False, slow_mo=1000)
        page = browser.new_page()

        file_path = pathlib.Path(__file__).resolve().parent / "form.html"
        page.goto(file_path.as_uri())
        page.bring_to_front()

        page.wait_for_timeout(1000)
        page.fill("#blood_type", blood)
        page.fill("#product", product)

        page.wait_for_timeout(1000)
        page.click("#submit-btn")  # Click the button

        # Wait for the green text to appear
        page.wait_for_selector("#status", state="visible")
        page.wait_for_timeout(4000)

        # Take screenshot for Streamlit UI
        screenshot_path = pathlib.Path(__file__).resolve().parent / "legacy_success.png"
        page.screenshot(path=str(screenshot_path))

        browser.close()


if __name__ == "__main__":
    run()
