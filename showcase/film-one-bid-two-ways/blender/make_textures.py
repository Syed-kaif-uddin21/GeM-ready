"""Textures for the Blender shots, set in Anek Latin like the film: python make_textures.py OUTDIR"""
import sys, os, pathlib
import numpy as np
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright

out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anek+Latin:wdth,wght@75..125,100..800&display=swap">'
BASE = """* { margin:0; box-sizing:border-box } body { font-family:'Anek Latin', sans-serif; background:transparent; }
.bar { height:14px; border-radius:7px; background:#c9c6bd; margin:0 0 16px; }"""

def bars(widths):
    return "".join(f'<div class="bar" style="width:{w}%"></div>' for w in widths)

PAGES = {
    # A4 page of a bid document (an illustration): grey bars stand for text; only the clause the film is about is legible.
    "paper_canwork": (1240, 1754, f"""<div style="width:1240px;height:1754px;background:#F4F1E8;padding:120px 110px;color:#22253A">
      <div style="display:flex;justify-content:space-between;font-size:30px;color:#6b6a63"><span>Bid document</span><span>Page 14</span></div>
      <div style="height:2px;background:#b9b5aa;margin:22px 0 60px"></div>
      <div style="font-size:44px;font-weight:700;margin-bottom:36px">Additional terms set by the buyer</div>
      {bars([96, 92, 98, 64])}<div style="height:40px"></div>
      <div style="font-size:34px;font-weight:600;margin-bottom:22px;color:#4a4a52">4.2 Eligibility</div>
      {bars([94, 97, 88])}
      <div style="margin:34px -18px 34px;padding:26px 18px;background:rgba(242,214,120,.55);border-radius:8px">
        <div style="font-size:46px;font-weight:700;line-height:1.25">Turnover: at least 1.5 &times; the bid value.</div>
        <div style="font-size:46px;font-weight:700;line-height:1.25;color:#A52A22;text-decoration:underline;text-decoration-thickness:4px">No exemption for small firms.</div>
      </div>
      {bars([95, 90, 97, 93, 71])}<div style="height:40px"></div>
      <div style="font-size:34px;font-weight:600;margin-bottom:22px;color:#4a4a52">4.3 Documents</div>
      {bars([92, 96, 89, 94, 97, 58])}<div style="height:40px"></div>
      {bars([93, 88, 96, 62])}
      <div style="position:absolute;left:110px;top:1640px;font-size:24px;color:#8a877e">Illustration</div></div>"""),
}
CASES = {
    "label_digitech": ("Digitech Call System v. India Post Payments Bank", "Delhi High Court, W.P.(C) 15035/2025", "17 Feb 2026", "GeM bid GEM/2025/B/6646167"),
    "label_masjidmoth": ("Masjid Moth Cable Network v. Union of India", "Delhi High Court", "31 Aug 2026", "GeM bid GEM/2025/B/6030488"),
    "label_trijal": ("Trijal Construction v. Union of India", "Patna High Court, CWJC 12740/2025", "28 Apr 2026", "GeM bid GEM/2025/B/5878504"),
}
for key, (name, court, date, bid) in CASES.items():
    PAGES[key] = (1200, 640, f"""<div style="width:1200px;height:640px;background:#F6F3EA;padding:70px 80px;color:#1B1E3C;border-radius:18px">
      <div style="font-size:30px;color:#7a776e;margin-bottom:26px">Case file</div>
      <div style="font-size:62px;font-weight:700;line-height:1.08;margin-bottom:30px">{name}</div>
      <div style="font-size:36px;color:#3f4157;line-height:1.35">{court}<br>{date}<br>{bid}</div></div>""")
for i, txt in enumerate(["GeM bid, BHEL Bengaluru (demo)", "Company documents", "Past orders"]):
    PAGES[f"label_file{i}"] = (900, 260, f"""<div style="width:900px;height:260px;background:#F6F3EA;padding:60px 60px;color:#1B1E3C;border-radius:14px">
      <div style="font-size:64px;font-weight:600;line-height:1.1">{txt}</div></div>""")
for key, word in (("ink_disqualified", "Disqualified"), ("ink_dismissed", "Dismissed")):
    PAGES[key] = (1800, 420, f"""<div style="width:1800px;height:420px;display:flex;align-items:center;justify-content:center">
      <div style="border:22px solid #000;border-radius:34px;padding:10px 60px 26px;font-size:230px;font-weight:800;line-height:1;color:#000;font-stretch:100%">{word}</div></div>""")

with sync_playwright() as p:
    b = p.chromium.launch()
    for key, (w, h, body) in PAGES.items():
        pg = b.new_page(viewport={"width": w, "height": h})
        pg.set_content(f"<!DOCTYPE html><html><head>{FONT}<style>{BASE}</style></head><body>{body}</body></html>")
        pg.wait_for_timeout(1200)
        pg.screenshot(path=str(out / f"{key}.png"), omit_background=key.startswith("ink_"))
        pg.close()
    b.close()

# Ink: black-on-transparent text becomes an alpha mask with uneven coverage, speckles and a soft edge, like a real rubber stamp.
rng = np.random.default_rng(7)
for key in ("ink_disqualified", "ink_dismissed"):
    im = Image.open(out / f"{key}.png").convert("RGBA")
    a = np.asarray(im)[..., 3].astype(np.float32) / 255
    h, w = a.shape
    def noise(scale):
        n = rng.random((h // scale + 2, w // scale + 2)).astype(np.float32)
        return np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 255
    cover = 0.55 * noise(40) + 0.3 * noise(9) + 0.15 * noise(2)
    mask = a * np.clip((cover - 0.12) * 3.4, 0, 1)
    speck = (noise(1) > 0.985).astype(np.float32) * a
    mask = np.clip(mask - speck * 0.9, 0, 1)
    soft = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255
    rgba = np.zeros((h, w, 4), np.uint8)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = 178, 38, 34
    rgba[..., 3] = (soft * 235).astype(np.uint8)
    Image.fromarray(rgba).save(out / f"{key}.png")
print(sorted(os.listdir(out)))
