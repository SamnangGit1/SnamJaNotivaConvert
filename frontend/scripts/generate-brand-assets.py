"""Generate Notiva favicon and social preview assets from the official logo."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

PUBLIC = Path(__file__).resolve().parents[1] / "public"
LOGO = Image.open(PUBLIC / "notiva-logo.png").convert("RGBA")


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        ["C:/Windows/Fonts/arialbd.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
        if bold
        else ["C:/Windows/Fonts/arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
    )
    for path in candidates:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


for size, name in [(32, "favicon-32.png"), (180, "apple-touch-icon.png"), (192, "icon-192.png"), (512, "icon-512.png")]:
    LOGO.resize((size, size), Image.Resampling.LANCZOS).save(PUBLIC / name, optimize=True)
LOGO.save(PUBLIC / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])

# The SVG embeds the original PNG mark so every favicon keeps the exact logo artwork.
import base64

logo_data = base64.b64encode((PUBLIC / "notiva-logo.png").read_bytes()).decode("ascii")
(PUBLIC / "favicon.svg").write_text(
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><image width="1024" height="1024" href="data:image/png;base64,{logo_data}"/></svg>',
    encoding="utf-8",
)

# 1200x630 Open Graph image, sized for Telegram, Facebook, and Messenger cards.
width, height = 1200, 630
image = Image.new("RGB", (width, height))
pixels = image.load()
for y in range(height):
    for x in range(width):
        t = x / width
        pixels[x, y] = (int(17 + 43 * t), int(24 + 27 * t), int(51 + 80 * t))

draw = ImageDraw.Draw(image, "RGBA")
draw.rounded_rectangle((46, 42, 1154, 588), radius=38, fill=(255, 255, 255, 12), outline=(255, 255, 255, 32), width=2)
draw.ellipse((850, -240, 1320, 230), fill=(112, 87, 232, 42))
draw.ellipse((-190, 400, 300, 890), fill=(42, 205, 186, 22))

logo_size = 238
logo = LOGO.resize((logo_size, logo_size), Image.Resampling.LANCZOS)
image.alpha_composite(logo, (120, 195)) if image.mode == "RGBA" else image.paste(logo, (120, 195), logo)
draw = ImageDraw.Draw(image)
draw.rounded_rectangle((410, 208, 416, 424), radius=3, fill="#31d0bd")
draw.text((466, 218), "Notiva Convert", font=font(64, True), fill="#ffffff")
draw.text((470, 316), "Fast, Private File Conversion", font=font(31), fill="#cbd5ff")
draw.rounded_rectangle((470, 389, 706, 394), radius=2, fill="#31d0bd")
draw.text((470, 444), "Convert files quickly and securely.", font=font(24), fill="#e6eaff")
draw.text((470, 480), "Your files stay private.", font=font(24), fill="#e6eaff")
draw.text((470, 548), "snamjanotivaconvert.vercel.app", font=font(18), fill="#aab6de")
image.save(PUBLIC / "notiva-social.png", format="PNG", optimize=True)
