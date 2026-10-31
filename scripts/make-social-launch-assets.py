from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "artifacts" / "social-launch-simple-2026-10-21"
OUT.mkdir(parents=True, exist_ok=True)

BG = Path("/Users/tk/.codex/generated_images/01a15e63-ab16-7ee1-9181-666d0f35177a/exec-251ca1cd-31f8-4d32-9fee-3c35e83fc363.png")
SCREENS = [
    Path("/Users/tk/Desktop/Screenshot iPhone 17 Pro 21.10.2026 at 15.18.22.png"),
    Path("/Users/tk/Desktop/Screenshot iPhone 17 Pro 21.10.2026 at 15.19.42.png"),
    Path("/Users/tk/Desktop/Screenshot iPhone 17 Pro 21.10.2026 at 15.19.58.png"),
]
LOGO = ROOT / "assets" / "images" / "brand-header.png"

FONT = "/System/Library/Fonts/SFNS.ttf"
FONT_ROUNDED = "/System/Library/Fonts/SFNSRounded.ttf"
YELLOW = "#FFD400"
WHITE = "#F7F7F5"
MUTED = "#C8CBCF"


def font(size, rounded=False):
    return ImageFont.truetype(FONT_ROUNDED if rounded else FONT, size=size)


def cover(im, size):
    scale = max(size[0] / im.width, size[1] / im.height)
    resized = im.resize((round(im.width * scale), round(im.height * scale)), Image.Resampling.LANCZOS)
    left = (resized.width - size[0]) // 2
    top = (resized.height - size[1]) // 2
    return resized.crop((left, top, left + size[0], top + size[1]))


def fit(im, box):
    scale = min(box[0] / im.width, box[1] / im.height)
    return im.resize((round(im.width * scale), round(im.height * scale)), Image.Resampling.LANCZOS)


def background(size):
    top = (9, 13, 19)
    bottom = (15, 23, 34)
    bg = Image.new("RGBA", size, top + (255,))
    px = bg.load()
    for y in range(size[1]):
        t = y / max(1, size[1] - 1)
        row = tuple(round(top[i] * (1 - t) + bottom[i] * t) for i in range(3)) + (255,)
        for x in range(size[0]):
            px[x, y] = row
    overlay = Image.new("RGBA", size, (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.ellipse((size[0] * .57, -size[0] * .22, size[0] * 1.28, size[0] * .49), fill=(0, 112, 160, 20))
    od.rectangle((0, size[1] - 7, size[0], size[1]), fill=(255, 212, 0, 255))
    return Image.alpha_composite(bg, overlay)


def add_logo(canvas, x, y, max_w):
    logo = Image.open(LOGO).convert("RGBA")
    logo = fit(logo, (max_w, round(max_w * .42)))
    canvas.alpha_composite(logo, (x, y))
    return logo.size


def add_phone(canvas, shot_path, x, y, width, angle=0):
    shot = Image.open(shot_path).convert("RGB")
    height = round(width * shot.height / shot.width)
    shot = shot.resize((width, height), Image.Resampling.LANCZOS)
    radius = max(18, width // 12)
    frame_pad = max(8, width // 28)
    phone = Image.new("RGBA", (width + frame_pad * 2, height + frame_pad * 2), (0, 0, 0, 0))
    mask = Image.new("L", (width, height), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, width, height), radius=radius, fill=255)
    framed = Image.new("RGBA", phone.size, (10, 12, 14, 255))
    phone.alpha_composite(framed)
    phone.paste(shot, (frame_pad, frame_pad), mask)
    ImageDraw.Draw(phone).rounded_rectangle((0, 0, phone.width - 1, phone.height - 1), radius=radius + frame_pad, outline=(255, 255, 255, 75), width=2)
    shadow = Image.new("RGBA", (phone.width + 100, phone.height + 100), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((50, 50, 50 + phone.width, 50 + phone.height), radius=radius, fill=(0, 0, 0, 210))
    shadow = shadow.filter(ImageFilter.GaussianBlur(28))
    if angle:
        phone = phone.rotate(angle, expand=True, resample=Image.Resampling.BICUBIC)
        shadow = shadow.rotate(angle, expand=True, resample=Image.Resampling.BICUBIC)
    canvas.alpha_composite(shadow, (x - 50, y - 25))
    canvas.alpha_composite(phone, (x, y))


def pill(draw, xy, text, size=28):
    f = font(size, True)
    box = draw.textbbox((0, 0), text, font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    x, y = xy
    draw.rounded_rectangle((x, y, x + w + 42, y + h + 26), radius=(h + 26)//2, fill=(255, 212, 0, 235))
    draw.text((x + 21, y + 10), text, font=f, fill="#111111")


def linkedin():
    size = (1200, 627)
    c = background(size)
    d = ImageDraw.Draw(c)
    add_logo(c, 68, 38, 290)
    d.rectangle((70, 174, 148, 180), fill=YELLOW)
    d.text((70, 212), "Sarı Araba artık yayında", font=font(50), fill=WHITE)
    d.text((72, 284), "Araç ticareti ve galeri yönetimi deneyimi", font=font(25), fill=MUTED)
    d.text((72, 350), "App Store ve Google Play'den indirebilirsiniz.", font=font(24), fill=WHITE)
    d.line((72, 411, 525, 411), fill=(255, 255, 255, 55), width=1)
    d.text((72, 442), "sariaraba.com.tr", font=font(22), fill=YELLOW)
    add_phone(c, SCREENS[1], 710, 34, 224, 0)
    add_phone(c, SCREENS[0], 934, 34, 224, 0)
    c.convert("RGB").save(OUT / "linkedin-sade-1200x627.jpg", quality=94, subsampling=0)


def instagram_feed():
    size = (1080, 1350)
    c = background(size)
    d = ImageDraw.Draw(c)
    add_logo(c, 70, 46, 345)
    d.rectangle((70, 248, 142, 254), fill=YELLOW)
    d.text((70, 286), "Sarı Araba\nartık yayında", font=font(67), fill=WHITE, spacing=3)
    d.text((72, 460), "Araç ticareti ve galeri yönetimi oyunu", font=font(27), fill=MUTED)
    add_phone(c, SCREENS[0], 340, 550, 420, 0)
    d.line((70, 1190, 1010, 1190), fill=(255, 255, 255, 55), width=1)
    d.text((70, 1224), "APP STORE  •  GOOGLE PLAY", font=font(25), fill=YELLOW)
    d.text((738, 1224), "sariaraba.com.tr", font=font(22), fill=WHITE)
    c.convert("RGB").save(OUT / "instagram-feed-sade-1080x1350.jpg", quality=95, subsampling=0)


def story():
    size = (1080, 1920)
    c = background(size)
    d = ImageDraw.Draw(c)
    add_logo(c, 70, 64, 355)
    d.rectangle((70, 284, 142, 290), fill=YELLOW)
    d.text((70, 330), "Sarı Araba\nartık yayında", font=font(72), fill=WHITE, spacing=2)
    d.text((74, 514), "Araç ticareti ve galeri yönetimi deneyimi", font=font(28), fill=MUTED)
    add_phone(c, SCREENS[2], 335, 650, 430, 0)
    d.line((70, 1710, 1010, 1710), fill=(255, 255, 255, 55), width=1)
    d.text((70, 1750), "App Store ve Google Play'den indirebilirsiniz.", font=font(27), fill=WHITE)
    d.text((70, 1812), "sariaraba.com.tr", font=font(25), fill=YELLOW)
    c.convert("RGB").save(OUT / "instagram-story-sade-1080x1920.jpg", quality=95, subsampling=0)


linkedin()
instagram_feed()
story()
print(OUT)
