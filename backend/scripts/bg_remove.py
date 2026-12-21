import io
import sys
from PIL import Image
from rembg import new_session, remove

_SESSION = None


def get_session():
    global _SESSION
    if _SESSION is None:
        _SESSION = new_session("u2net")
    return _SESSION


def main() -> None:
    if len(sys.argv) < 3:
        print("Usage: bg_remove.py <input_path> <output_path> [format] [bg_hex]", file=sys.stderr)
        sys.exit(1)

    input_path = sys.argv[1]
    output_path = sys.argv[2]
    out_format = sys.argv[3].lower() if len(sys.argv) > 3 else "png"
    bg_hex = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] else "#ffffff"

    with open(input_path, "rb") as f:
        input_bytes = f.read()

    result_bytes = remove(input_bytes, session=get_session())
    img = Image.open(io.BytesIO(result_bytes)).convert("RGBA")

    if out_format in ("jpg", "jpeg"):
        bg = Image.new("RGBA", img.size, bg_hex)
        bg.paste(img, (0, 0), img)
        bg.convert("RGB").save(output_path, format="JPEG", quality=95)
    elif out_format == "webp":
        img.save(output_path, format="WEBP", quality=95, lossless=True)
    else:
        img.save(output_path, format="PNG")


if __name__ == "__main__":
    main()
