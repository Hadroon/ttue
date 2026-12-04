# Regenerates favicon.png, favicon.ico, apple-touch-icon.png and og-image.png in frontend/public from logo-original.png.
# Usage (needs Pillow and Windows Segoe UI fonts): python frontend/brand/make-icons.py
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

BRAND = Path(__file__).resolve().parent
PUBLIC = BRAND.parent / "public"
FONTS = Path("C:/Windows/Fonts")

BG = (247, 249, 255)        # --bg
TEXT = (11, 16, 32)         # --text
MUTED = (59, 64, 90)        # --muted
STRIPE = [(11, 153, 213), (82, 174, 93), (249, 149, 52), (255, 204, 70)]  # --logo-* colours


def save_png(img, path, max_bytes=60_000):
    img.save(path, optimize=True)
    if path.stat().st_size > max_bytes and img.mode == "RGBA":
        img.quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(path, optimize=True)


def cropped(logo, pad_ratio):
    """Square crop around the visible artwork with the given relative padding."""
    l, t, r, b = logo.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
    side = max(r - l, b - t)
    side_padded = round(side * (1 + 2 * pad_ratio))
    cx, cy = (l + r) / 2, (t + b) / 2
    canvas = Image.new("RGBA", (side_padded, side_padded), (0, 0, 0, 0))
    region = logo.crop((round(cx - side / 2), round(cy - side / 2), round(cx + side / 2), round(cy + side / 2)))
    off = (side_padded - region.width) // 2
    canvas.alpha_composite(region, (off, off))
    return canvas


def fit_font(draw, text, path, start, max_width):
    size = start
    while size > 10:
        font = ImageFont.truetype(str(path), size)
        if draw.textlength(text, font=font) <= max_width:
            return font
        size -= 2
    return ImageFont.truetype(str(path), size)


def wrap(draw, text, font, max_width):
    """One line if it fits, otherwise the most balanced two-line split (avoids orphan words)."""
    if draw.textlength(text, font=font) <= max_width:
        return [text]
    words = text.split()
    splits = [(" ".join(words[:i]), " ".join(words[i:])) for i in range(1, len(words))]
    return list(min(splits, key=lambda s: max(draw.textlength(part, font=font) for part in s)))


def og_image(logo):
    w, h = 1200, 630
    img = Image.new("RGB", (w, h), BG)
    draw = ImageDraw.Draw(img)

    stripe_h = 12
    seg = w / len(STRIPE)
    for i, colour in enumerate(STRIPE):
        draw.rectangle((round(i * seg), h - stripe_h, round((i + 1) * seg), h), fill=colour)

    logo_size = 340
    margin = 90
    mark = cropped(logo, 0).resize((logo_size, logo_size), Image.LANCZOS)
    logo_y = (h - stripe_h - logo_size) // 2
    img.paste(mark, (margin, logo_y), mark)

    text_x = margin + logo_size + 70
    text_w = w - margin - text_x
    title_font = fit_font(draw, "Time to Unite Earth", FONTS / "segoeuib.ttf", 76, text_w)
    sub_font = ImageFont.truetype(str(FONTS / "segoeui.ttf"), 38)
    title_lines = wrap(draw, "Time to Unite Earth", title_font, text_w)
    sub_lines = wrap(draw, "Shaping our future, together and directly.", sub_font, text_w)

    def line_h(font):
        asc, desc = font.getmetrics()
        return asc + desc

    gap = 26
    block_h = len(title_lines) * line_h(title_font) + gap + len(sub_lines) * round(line_h(sub_font) * 1.1)
    y = (h - stripe_h - block_h) // 2
    for line in title_lines:
        draw.text((text_x, y), line, font=title_font, fill=TEXT)
        y += line_h(title_font)
    y += gap
    for line in sub_lines:
        draw.text((text_x, y), line, font=sub_font, fill=MUTED)
        y += round(line_h(sub_font) * 1.1)

    img.save(PUBLIC / "og-image.png", optimize=True)


def main():
    logo = Image.open(BRAND / "logo-original.png").convert("RGBA")

    save_png(logo.resize((256, 256), Image.LANCZOS), PUBLIC / "favicon.png")

    tight = cropped(logo, 0.02)
    icons = [tight.resize((s, s), Image.LANCZOS) for s in (48, 32, 16)]
    icons[0].save(PUBLIC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)], append_images=icons[1:])

    touch = Image.new("RGBA", (180, 180), (255, 255, 255, 255))
    mark = cropped(logo, 0.08).resize((180, 180), Image.LANCZOS)
    touch.alpha_composite(mark)
    touch.convert("RGB").save(PUBLIC / "apple-touch-icon.png", optimize=True)

    og_image(logo)


if __name__ == "__main__":
    main()
