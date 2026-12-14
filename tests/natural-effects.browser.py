"""Production-page smoke and visual-layer checks for the eight new effects."""
import os
from datetime import datetime
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = os.environ.get("NAM_EFFECT_SCREENSHOTS")


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def exercise(browser, origin, width, height):
    context = browser.new_context(
        viewport={"width": width, "height": height}, device_scale_factor=1,
        timezone_id="America/New_York", color_scheme="dark",
        reduced_motion="no-preference", service_workers="block",
    )
    context.route("**/*", lambda route: route.continue_()
                  if route.request.url.startswith(origin + "/") else route.abort())
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""(() => {
        window.NOW_AND_MORE_CONFIG = {gossipApi: ""};
        localStorage.setItem("nam-lang", "en");
        sessionStorage.setItem("nam-sky-geo", JSON.stringify({lat:39.1,lon:-77.2}));
    })();""")
    try:
        page.clock.set_fixed_time(datetime.fromisoformat("2026-12-10T17:00:00+00:00"))
        page.goto(origin + "/")
        page.wait_for_function("window.__namFxState && typeof specialEffects !== 'undefined'")
        page.wait_for_function("document.querySelector('#dig-h').textContent !== '00'")

        def show(iso, mode, location=None):
            page.clock.set_fixed_time(datetime.fromisoformat(iso.replace("Z", "+00:00")))
            page.evaluate("""p => {
                if (p) {
                    skyGeoState = {status:"granted",lat:p.lat,lon:p.lon};
                    sessionStorage.setItem("nam-sky-geo",JSON.stringify(p));
                } else {
                    skyGeoState = {status:"denied"};
                    sessionStorage.removeItem("nam-sky-geo");
                }
                applySpecialDay(new Date());
            }""", location)
            assert page.evaluate("window.__namFxState.animMode") == mode, (
                iso, mode, page.evaluate("window.__namFxState"))
            assert page.evaluate("getComputedStyle(document.querySelector('#fx-canvas')).pointerEvents") == "none"
            if mode in {"solar-eclipse","lunar-eclipse","supermoon","blue-moon","frost"}:
                assert page.locator("body").get_attribute("data-event") == mode
                assert page.evaluate("getComputedStyle(document.querySelector('#event-glow')).backgroundImage !== 'none'")
                page.wait_for_function("Number(getComputedStyle(document.querySelector('#event-glow')).opacity) > 0.001")
            else:
                assert page.locator("body").get_attribute("data-event") is None
            if mode == "thunder":
                page.wait_for_function("""() => {
                    const c=document.querySelector("#fx-canvas");
                    return c.getContext("2d").getImageData(Math.floor(c.width*.78),Math.floor(c.height*.12),1,1).data[3]>0;
                }""", timeout=9000)
            elif mode in {"dew","fireworks","celebration"}:
                page.wait_for_function("window.__namFxState.particleCount > 0")
            if OUTPUT and mode:
                directory = Path(OUTPUT)
                directory.mkdir(parents=True, exist_ok=True)
                page.screenshot(path=str(directory / f"{width}-{mode}.png"))

        maryland = {"lat":39.1,"lon":-77.2}
        show("2024-04-08T18:42:00Z", "solar-eclipse", {"lat":32.78,"lon":-96.8})
        assert page.evaluate("window.__namFxState.event.kind") == "total"
        page.evaluate("document.querySelector('#fx-off').click()")
        assert page.locator("body").get_attribute("data-event") is None
        page.evaluate("document.querySelector('#fx-on').click()")
        assert page.locator("body").get_attribute("data-event") == "solar-eclipse"
        page.emulate_media(reduced_motion="reduce")
        page.wait_for_function("window.__namFxState.animMode === null")
        page.emulate_media(reduced_motion="no-preference")
        page.wait_for_function("window.__namFxState.animMode === 'solar-eclipse'")
        show("2024-04-08T18:42:00Z", None, {"lat":35.68,"lon":139.69})
        show("2024-04-08T18:42:00Z", None)
        show("2025-03-14T06:59:00Z", "lunar-eclipse", maryland)
        show("2026-12-24T01:28:00Z", "supermoon", maryland)
        show("2026-05-31T03:00:00Z", "blue-moon", maryland)
        for angle, mode in [(345, "thunder"), (165, "dew"), (210, "frost")]:
            instant = page.evaluate("""a => NAM_EPHEMERIS.solarTermInstantsForYear(2027)
                .find(x => x.angle === a).instant.toISOString()""", angle)
            show(instant, mode, maryland)
        # July 11, local New York noon: flowers, balloons and streamers.
        show("2026-07-11T16:00:00Z", "celebration", maryland)
        assert "July 11, 2026 ·" not in page.evaluate("document.body.innerText")

        page.evaluate("localStorage.removeItem('nam-fireworks-2027')")
        show("2027-01-01T05:00:01Z", "fireworks", maryland)
        assert page.evaluate("localStorage.getItem('nam-fireworks-2027')") == "1"
        page.wait_for_function("window.__namFxState.animMode === null", timeout=9000)
        page.evaluate("applySpecialDay(new Date())")
        assert page.evaluate("window.__namFxState.animMode") is None
        page.reload()
        page.wait_for_function("window.__namFxState && window.__namFxState.fxEnabled")
        assert page.evaluate("window.__namFxState.animMode") is None
        assert not errors, errors
    finally:
        context.close()


def main():
    handler = partial(QuietHandler, directory=str(ROOT))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        origin = f"http://127.0.0.1:{server.server_port}"
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(executable_path=os.environ.get("NAM_CHROMIUM_EXECUTABLE"))
                try:
                    for width, height in [(390, 844), (1280, 800)]:
                        exercise(browser, origin, width, height)
                        print(f"natural effects {width}x{height}: passed")
                finally:
                    browser.close()
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
