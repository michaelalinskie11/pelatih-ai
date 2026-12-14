"""Ubah potret pelatih (halaman /lab?view=potret) menjadi gambar komik bertinta.

    python scripts/assets/build-comic.py <folder berisi potret-*.png 900x900>
"""

import math
import pathlib
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

SRC = pathlib.Path(sys.argv[1])
OUT = pathlib.Path("public/komik")
OUT.mkdir(parents=True, exist_ok=True)
S = 2  # digambar dua kali lebih besar supaya tepinya halus
INK = (11, 13, 20)

# pose: berkas, mulut (x, y, lebar, tinggi), mata kiri, mata kanan, alis marah (0..1)
POSES = {
    "tunjuk": ("gusar-4", (446, 324, 40, 36), (417, 277), (461, 274), 1),
    "tenang": ("instruksi-10", (491, 324, 24, 13), (478, 276), (514, 290), 0),
    "marah": ("marah-8", (477, 347, 38, 32), (448, 300), (490, 294), 1),
    "kepal": ("sorak2-1.5", (376, 299, 42, 40), (354, 248), (399, 253), 0.8),
}


def grow(mask, r):
    for _ in range(r // 4):
        mask = mask.filter(ImageFilter.MaxFilter(9))
    return mask.filter(ImageFilter.GaussianBlur(1.6))


for name, (file, (mx, my, mw, mh), le, re_, angry) in POSES.items():
    im = Image.open(SRC / f"potret-{file}.png").convert("RGBA").resize((900 * S, 900 * S), Image.LANCZOS)
    alpha = im.getchannel("A").point(lambda v: 255 if v > 120 else 0)
    flat = Image.new("RGB", im.size, (128, 128, 128))
    flat.paste(im, (0, 0), alpha)
    a = np.asarray(flat.filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.GaussianBlur(2)), float) / 255
    lum = a @ np.array([0.299, 0.587, 0.114])

    # Warna rata: tiga tingkat terang, warnanya dipertajam.
    tone = np.select([lum < 0.10, lum < 0.30, lum < 0.62], [0.10, 0.24, 0.52], 0.86)
    col = a / np.maximum(lum, 0.03)[..., None] * tone[..., None]
    grey = tone[..., None]
    col = np.clip(grey + (col - grey) * 1.45, 0, 1)
    cloth = (a[..., 2] > a[..., 0] * 1.02) & (lum < 0.34)
    col[cloth] = (tone[cloth][:, None] * np.array([0.55, 0.85, 1.75])).clip(0, 1)

    # Bayangan titik-titik cetak (halftone) pada daerah setengah gelap.
    yy, xx = np.mgrid[0 : 900 * S, 0 : 900 * S]
    u, v = (xx + yy) / 13.0, (xx - yy) / 13.0
    dots = (u - np.round(u)) ** 2 + (v - np.round(v)) ** 2
    shade = np.clip((0.62 - lum) / 0.4, 0, 1)
    col[(dots < 0.17 * shade) & (lum > 0.16)] *= 0.5

    # Garis tinta dari perubahan terang dan warna.
    g = np.asarray(Image.fromarray((lum * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(2.2)), float) / 255
    edge = np.hypot(np.gradient(g, axis=0), np.gradient(g, axis=1)) / (0.12 + g)
    line = Image.fromarray((edge > 0.062).astype("uint8") * 255).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(1.1))
    art = Image.fromarray((col * 255).astype("uint8"))
    art.paste(INK, (0, 0), line)

    d = ImageDraw.Draw(art)
    tilt = math.atan2(re_[1] - le[1], re_[0] - le[0])

    def turn(cx, cy, pts):
        c, s = math.cos(tilt), math.sin(tilt)
        return [((cx + x * c - y * s) * S, (cy + x * s + y * c) * S) for x, y in pts]

    # Mulut berteriak: rongga, gigi atas, lidah.
    ring = [(mw / 2 * math.cos(t), mh / 2 * math.sin(t) * (1.12 if math.sin(t) > 0 else 0.8)) for t in np.linspace(0, 2 * math.pi, 40)]
    d.polygon(turn(mx, my, [(x * 1.16, y * 1.16) for x, y in ring]), fill=INK)
    d.polygon(turn(mx, my, ring), fill=(92, 14, 22))
    if mh > 20:
        d.polygon(turn(mx, my, [(x * 0.62, mh * 0.2 + y * 0.42) for x, y in ring]), fill=(226, 84, 92))
        d.polygon(turn(mx, my, [(x * 0.86, y * 0.9) for x, y in ring if y < -mh * 0.17]), fill=(255, 255, 255))
    # Mata dan alis
    for (ex, ey), side in ((le, 1), (re_, -1)):
        d.polygon(turn(ex, ey, [(-9, 0), (-3, -4.5), (5, -4), (9, 0), (3, 3.5), (-4, 3.5)]), fill=(255, 255, 255), outline=INK)
        d.ellipse([(ex - 3.4) * S, (ey - 3.8) * S, (ex + 3.4) * S, (ey + 3) * S], fill=INK)
        dip = 7 * angry
        d.polygon(turn(ex, ey - 12, [(-13 * side, -3 - dip * 0.5), (12 * side, dip), (13 * side, dip + 5), (-12 * side, 2 - dip * 0.5)]), fill=INK)

    # Garis luar: tinta tebal, lalu putih seperti stiker.
    out = Image.new("RGBA", art.size, (0, 0, 0, 0))
    out.paste((255, 255, 255, 255), (0, 0), grow(alpha, 36))
    out.paste((*INK, 255), (0, 0), grow(alpha, 16))
    out.paste(art, (0, 0), alpha.filter(ImageFilter.GaussianBlur(1)))
    box = out.getbbox()
    out = out.crop((box[0], box[1], box[2], 900 * S - 1))
    k = 640 / out.height
    out = out.resize((round(out.width * k), 640), Image.LANCZOS)
    out.save(OUT / f"{name}.webp", quality=88, method=6)
    print(name, out.size, (OUT / f"{name}.webp").stat().st_size // 1024, "KB")
    if name == "marah":
        x0, y0 = (mx - 86) * S, (my - 104) * S
        face = art.copy()
        bg = Image.new("RGB", art.size, (255, 210, 31))
        bg.paste(face, (0, 0), alpha)
        bg.crop((x0, y0, x0 + 134 * S, y0 + 134 * S)).resize((160, 160), Image.LANCZOS).save(OUT / "wajah.webp", quality=88)
