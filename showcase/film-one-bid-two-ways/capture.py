"""Capture phone-size screens of the GeM-Ready simple view (preview on :3002) for the short film.

usage: python capture.py OUTDIR
Uses a fresh browser context, so it starts from the demo company with nothing unlocked.
"""
import pathlib, sys
from playwright.sync_api import sync_playwright

OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
URL = "http://localhost:3002/"

ISO_HTML = """<html><body style="font-family:Georgia,serif;padding:60px;border:14px double #2B3087;height:900px">
<p style="font:600 14px Arial;letter-spacing:2px;color:#C23A2B">MADE-UP DEMO CERTIFICATE, NOT A REAL ONE</p>
<h1 style="font-size:40px;margin:30px 0 10px">Certificate of Registration</h1>
<p style="font-size:20px">This is to certify that the Quality Management System of</p>
<h2>Sri Lakshmi Precision Engineering Pvt. Ltd.</h2>
<p style="font-size:20px">Peenya Industrial Area, Bengaluru 560058</p>
<p style="font-size:20px">has been assessed and found to conform to <b>ISO 9001:2015</b></p>
<p style="font-size:20px">Scope: CNC machining of flanges and manifold assemblies</p>
<p style="font-size:20px">Certificate No: DEMO-QMS-2026-0417</p>
<p style="font-size:20px">Date of issue: 01-07-2025</p>
<p style="font-size:20px">Valid until: 30-06-2028</p>
</body></html>"""

HIDE_DEV = "nextjs-portal, [data-nextjs-toast], #__next-build-watcher { display: none !important; }"


def settle(pg, ms=700):
    pg.wait_for_timeout(ms)


def shot(pg, name, full=False):
    pg.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", name, flush=True)


with sync_playwright() as p:
    b = p.chromium.launch()
    pdf_page = b.new_page()
    pdf_page.set_content(ISO_HTML)
    iso_pdf = OUT / "demo-iso-9001-certificate.pdf"
    pdf_page.pdf(path=str(iso_pdf), format="A4")
    pdf_page.close()

    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(URL)
    pg.wait_for_selector("text=Not ready yet", timeout=60000)
    pg.add_style_tag(content=HIDE_DEV)
    settle(pg, 1800)  # let the stamp animation finish
    shot(pg, "s01_fix_locked")
    shot(pg, "s01_fix_locked_full", full=True)

    steps = pg.get_by_role("navigation", name="Steps").get_by_role("button")
    steps.nth(0).click(); settle(pg)
    pg.evaluate("window.scrollTo(0,0)")
    shot(pg, "s02_docs")
    shot(pg, "s02_docs_full", full=True)

    steps.nth(1).click(); settle(pg)
    pg.evaluate("window.scrollTo(0,0)")
    shot(pg, "s03_check")
    shot(pg, "s03_check_full", full=True)
    read = pg.get_by_role("button", name="Read this PDF")
    if read.count():
        read.first.click()
        pg.wait_for_selector("text=See the result", timeout=60000)
        settle(pg)
        pg.evaluate("window.scrollTo(0,0)")
        shot(pg, "s04_check_read")
        shot(pg, "s04_check_read_full", full=True)

    steps.nth(2).click(); settle(pg)
    pg.evaluate("window.scrollTo(0,0)")
    pg.get_by_role("button", name="Unlock this bid for ₹299").click()
    settle(pg, 1200)
    pg.evaluate("window.scrollTo(0,0)")
    shot(pg, "s05_fix_unlocked")
    shot(pg, "s05_fix_unlocked_full", full=True)

    fix = pg.get_by_role("button", name="Upload the new certificate")
    fix.first.click(); settle(pg, 1200)
    shot(pg, "s06_docs_iso")

    pg.locator('input[type="file"]').first.set_input_files(str(iso_pdf))
    pg.wait_for_selector("text=Check what we read", timeout=60000)
    settle(pg)
    pg.get_by_label("Which document is it?").select_option("iso")
    date = pg.get_by_label("Valid till (leave empty if it has no end date)")
    if not date.input_value():
        date.fill("2028-06-30")
    pg.get_by_text("Check what we read").scroll_into_view_if_needed()
    pg.evaluate("window.scrollBy(0,-90)")
    settle(pg, 400)
    shot(pg, "s07_review")
    pg.get_by_role("button", name="Save document").click()
    settle(pg, 1500)
    shot(pg, "s07b_saved")

    steps.nth(2).click(); settle(pg, 1800)
    pg.evaluate("window.scrollTo(0,0)")
    shot(pg, "s08_fix_after")
    shot(pg, "s08_fix_after_full", full=True)

    steps.nth(3).click(); settle(pg)
    pg.evaluate("window.scrollTo(0,0)")
    shot(pg, "s09_packet")
    boxes = pg.get_by_role("checkbox")
    for i in range(boxes.count()):
        if not boxes.nth(i).is_checked():
            boxes.nth(i).check()
    settle(pg, 300)
    pg.get_by_role("button", name="Make my packet").click()
    pg.wait_for_selector("text=Your packet is ready", timeout=60000)
    settle(pg)
    pg.get_by_text("Your packet is ready").scroll_into_view_if_needed()
    pg.evaluate("window.scrollBy(0,-260)")
    settle(pg, 400)
    shot(pg, "s10_packet_ready")
    shot(pg, "s10_packet_ready_full", full=True)

    b.close()
    if errors:
        print("PAGE ERRORS:", *errors[:20], sep="\n  ")
