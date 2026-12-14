"""Siapkan tekstur manusia & rumput dari Rocketbox (MIT) dan ambientCG (CC0).

    python scripts/assets/build-textures.py <Rocketbox/Assets> <folder Grass005>

Jersey asli (bergaris, bersponsor) tidak dipakai: yang disimpan hanya bayangan lipatan kain, kulit,
dan sepatunya. Warna, garis, lambang, nama, dan nomor digambar permainan (footballer/kit.ts).
"""

import json
import pathlib
import sys

import numpy as np
from PIL import Image, ImageFilter

SRC, GRASS = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
OUT = pathlib.Path("public/models/manusia")
HEADS = "Sports_Male_02 Sports_Male_03 Sports_Male_01 Sports_Male_04 Male_Adult_01 Male_Adult_06 Male_Adult_07 Male_Adult_08 Male_Adult_09 Male_Adult_10 Male_Adult_12 Male_Adult_16 Business_Male_04 Business_Male_05".split()
COACHES = "Business_Male_02 Business_Male_04 Male_Adult_03".split()
FANS = "Male_Adult_01 Male_Adult_06 Male_Adult_10 Male_Adult_12 Male_Adult_16 Male_Adult_20 Male_Adult_17 Female_Adult_01 Female_Adult_03 Female_Adult_06 Female_Adult_08 Female_Adult_12 Female_Adult_17".split()


def tex(name, kind):
    f = next(SRC.glob(f"Avatars/*/{name}/Textures/*_{kind}.tga"), None)
    return Image.open(f) if f else None


def save(im, name, q=84):
    im.save(OUT / name, quality=q, method=6)
    print(name, (OUT / name).stat().st_size // 1024, "KB")


def lum(a):
    return a @ np.array([0.299, 0.587, 0.114])


# --- Seragam -------------------------------------------------------------------
N = 1024
color = np.asarray(tex(HEADS[0], "body_color").convert("RGB").resize((N, N), Image.LANCZOS), float) / 255
normal_im = tex(HEADS[0], "body_normal").convert("RGB").resize((N, N), Image.LANCZOS)
normal = np.asarray(normal_im, float) / 255 * 2 - 1


def box(x0, y0, x1, y1):
    m = np.zeros((N, N), bool)
    s = N / 1000
    m[int(y0 * s) : int(y1 * s), int(x0 * s) : int(x1 * s)] = True
    return m


# Kain: lipatan dibaca dari peta normal, jadi garis dan sponsor jersey lama tidak ikut.
fold = 0.5 + 0.5 * (normal[..., 1] * 0.75 + normal[..., 0] * 0.35)
blur = np.asarray(Image.fromarray((fold * 255).clip(0, 255).astype("uint8")).filter(ImageFilter.GaussianBlur(60)), float) / 255
cloth = 0.88 + (fold - blur) * 0.85
rng = np.random.default_rng(4)
cloth += rng.normal(0, 0.012, cloth.shape)
shade = np.repeat(cloth.clip(0.35, 1)[..., None], 3, 2)

arms = (box(0, 585, 298, 1000) | box(702, 585, 1000, 1000)) & (lum(color) > 0.05) & ~(box(232, 585, 300, 632) | box(700, 585, 768, 632))
boots = box(205, 690, 325, 870) | box(205, 852, 400, 1000) | box(675, 690, 795, 870) | box(600, 852, 795, 1000)
hue = color[..., 0] - color[..., 2]
skin = (box(0, 213, 283, 312) | box(717, 213, 1000, 312)) | (arms & ~(boots & (hue < 0.12)))
mean = color[box(80, 680, 220, 840)].mean(0)
shade[skin] = (color / mean * 0.8).clip(0, 1)[skin]
boot = boots & ~skin
shade[boot] = np.repeat((lum(color) * 1.05).clip(0, 1)[..., None], 3, 2)[boot]
save(Image.fromarray((shade * 255).astype("uint8")), "seragam-bayangan.webp", 88)
save(normal_im, "seragam-normal.webp", 86)

# --- Kepala --------------------------------------------------------------------
skins = []
for i, h in enumerate(HEADS):
    c = tex(h, "head_color").convert("RGB")
    a = np.asarray(c.resize((1000, 1000)), float)
    skins.append("#%02x%02x%02x" % tuple(int(v) for v in np.median(a[620:700, 420:580].reshape(-1, 3), 0)))
    save(c.resize((512, 512), Image.LANCZOS), f"kepala{i}.webp", 86)
    save(tex(h, "head_normal").convert("RGB").resize((512, 512), Image.LANCZOS), f"kepala{i}-normal.webp", 78)
    o = tex(h, "opacity_color")
    if o:
        save(o.convert("RGBA").resize((512, 512), Image.LANCZOS), f"rambut{i}.webp", 80)
(OUT / "kulit.json").write_text(json.dumps(skins))
print(skins)

# --- Pelatih ---------------------------------------------------------------------
for i, h in enumerate(COACHES):
    save(tex(h, "body_color").convert("RGB").resize((1024, 1024), Image.LANCZOS), f"pelatih{i}-badan.webp")
    save(tex(h, "body_normal").convert("RGB").resize((512, 512), Image.LANCZOS), f"pelatih{i}-badan-normal.webp", 78)
    save(tex(h, "head_color").convert("RGB").resize((512, 512), Image.LANCZOS), f"pelatih{i}-kepala.webp", 86)

# --- Penonton: atlas 4 x 4 ---------------------------------------------------------
atlas = Image.new("RGB", (2048, 1024))
for i, h in enumerate(FANS):
    x, y = (i % 4) * 512, (i // 4) * 256
    atlas.paste(tex(h, "body_color").convert("RGB").resize((256, 256), Image.LANCZOS), (x, y))
    atlas.paste(tex(h, "head_color").convert("RGB").resize((256, 256), Image.LANCZOS), (x + 256, y))
save(atlas, "penonton.webp", 82)

# --- Rumput -----------------------------------------------------------------------
g = OUT.parent.parent / "textures"
g.mkdir(exist_ok=True)
for kind, name, q in (("Color", "rumput.webp", 80), ("NormalGL", "rumput-normal.webp", 78)):
    im = Image.open(next(GRASS.glob(f"*_{kind}.jpg"))).convert("RGB")
    im.save(g / name, quality=q, method=6)
    print(name, (g / name).stat().st_size // 1024, "KB")
