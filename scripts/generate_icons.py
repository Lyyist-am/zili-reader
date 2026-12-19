#!/usr/bin/env python3
"""Generate Zili brand icons for desktop, Android and iOS with Pillow.

Usage: python scripts/generate_icons.py
Requires Pillow and a CJK font (Microsoft YaHei on Windows, PingFang on macOS,
or Noto Sans CJK on Linux). Only the generated PNG/ICO files are committed, so
normal builds do not need Python.
"""
from __future__ import annotations

import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
S = 1024
CREAM = (247, 238, 223)
AMBER = (230, 184, 115)
TEAL = (31, 57, 65)
INK = (25, 45, 43)

FONT_CANDIDATES = [
    os.environ.get("ZILI_ICON_FONT", ""),
    r"C:\Windows\Fonts\msyhbd.ttc",
    "/System/Library/Fonts/PingFang.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]


def find_font() -> str:
    for item in FONT_CANDIDATES:
        if item and Path(item).exists():
            return item
    raise SystemExit("No bold CJK font found. Set ZILI_ICON_FONT to a .ttf/.ttc file.")


FONT = find_font()


def gradient(size: int) -> Image.Image:
    """Diagonal deep-teal gradient."""
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * size)
            r = int(TEAL[0] + (INK[0] - TEAL[0]) * t)
            g = int(TEAL[1] + (INK[1] - TEAL[1]) * t)
            b = int(TEAL[2] + (INK[2] - TEAL[2]) * t)
            px[x, y] = (r, g, b)
    return img


def glyph_layer(size: int, glyph_ratio: float, dot: bool = True) -> Image.Image:
    """RGBA layer with the cream 字 and a small amber dot."""
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    font_size = int(size * glyph_ratio)
    font = ImageFont.truetype(FONT, font_size)
    box = draw.textbbox((0, 0), "字", font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    x = (size - w) / 2 - box[0] - size * 0.015
    y = (size - h) / 2 - box[1] - size * 0.02
    draw.text((x, y), "字", font=font, fill=CREAM + (255,))
    if dot:
        r = int(size * glyph_ratio * 0.085)
        dx = int(x + w * 0.96)
        dy = int(y + h * 0.99)
        draw.ellipse((dx - r, dy - r, dx + r, dy + r), fill=AMBER + (255,))
    return layer


def full_icon() -> Image.Image:
    base = gradient(S)
    draw = ImageDraw.Draw(base, "RGBA")
    # Quiet notebook grid + a faint oversized ring, matching the app's hero art.
    for pos in range(0, S, 128):
        draw.line((pos, 0, pos, S), fill=(255, 255, 255, 10), width=2)
        draw.line((0, pos, S, pos), fill=(255, 255, 255, 10), width=2)
    draw.ellipse((S * 0.62, S * 0.60, S * 1.22, S * 1.20), outline=(255, 255, 255, 22), width=20)
    layer = glyph_layer(S, 0.54)
    base = Image.alpha_composite(base.convert("RGBA"), layer)
    # Thin warm highlight for a tactile edge.
    edge = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(edge).rounded_rectangle((3, 3, S - 4, S - 4), radius=190, outline=(247, 238, 223, 50), width=4)
    return Image.alpha_composite(base, edge).convert("RGB")


def foreground_icon() -> Image.Image:
    """Transparent adaptive-icon foreground (glyph within the safe zone)."""
    return glyph_layer(S, 0.37, dot=True)


def main() -> None:
    icon = full_icon()
    fg = foreground_icon()
    build = ROOT / "build"
    icons_dir = build / "icons"
    icons_dir.mkdir(parents=True, exist_ok=True)
    icon.save(build / "icon.png")
    icon.save(build / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    # Apple requires an opaque 1024px icon (no alpha channel).
    icon.save(build / "icon-ios-1024.png")
    for size in (16, 24, 32, 48, 64, 128, 256, 512, 1024):
        icon.resize((size, size), Image.Resampling.LANCZOS).save(icons_dir / f"{size}x{size}.png")
    # A rounded web/launcher icon, transparent outside the corner radius.
    rounded = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, S - 1, S - 1), radius=210, fill=255)
    rounded.paste(icon, (0, 0), mask)
    rounded.save(build / "icon-rounded.png")

    android = ROOT / "android" / "app" / "src" / "main" / "res"
    if android.exists():
        legacy = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
        adaptive = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
        for density, size in legacy.items():
            target = android / f"mipmap-{density}"
            target.mkdir(parents=True, exist_ok=True)
            small = rounded.resize((size, size), Image.Resampling.LANCZOS)
            small.save(target / "ic_launcher.png")
            small.save(target / "ic_launcher_round.png")
            fg_size = adaptive[density]
            fg.resize((fg_size, fg_size), Image.Resampling.LANCZOS).save(target / "ic_launcher_foreground.png")
        colors = android / "values" / "ic_launcher_background.xml"
        if colors.exists():
            colors.write_text(
                '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#1F3941</color>\n</resources>\n',
                encoding="utf-8",
            )
        # Android 8+ adaptive icons: text-only foreground over the brand colour.
        anydpi = android / "mipmap-anydpi-v26"
        anydpi.mkdir(parents=True, exist_ok=True)
        adaptive_xml = (
            '<?xml version="1.0" encoding="utf-8"?>\n'
            '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
            '    <background android:drawable="@color/ic_launcher_background"/>\n'
            '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
            '</adaptive-icon>\n'
        )
        (anydpi / "ic_launcher.xml").write_text(adaptive_xml, encoding="utf-8")
        (anydpi / "ic_launcher_round.xml").write_text(adaptive_xml, encoding="utf-8")

    ios_icon = ROOT / "ios" / "App" / "App" / "Assets.xcassets" / "AppIcon.appiconset"
    if ios_icon.exists():
        icon.save(ios_icon / "AppIcon-512@2x.png")

    print("Icons generated: build/icon.ico, build/icon.png, build/icons/*, Android mipmaps, iOS AppIcon")


if __name__ == "__main__":
    main()
