import io
import sys
import time
from PIL import Image
from bg_runtime import load_session
from rembg import remove

_SESSION = None


def get_session():
    global _SESSION
    if _SESSION is None:
        _SESSION = load_session()
    return _SESSION


def main() -> None:
    if len(sys.argv) < 3:
        print("Usage: bg_remove.py <input_path> <output_path> [format] [bg_hex]", file=sys.stderr)
        sys.exit(1)

    input_path = sys.argv[1]
    output_path = sys.argv[2]
    out_format = sys.argv[3].lower() if len(sys.argv) > 3 else "png"
    bg_hex = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] else "#ffffff"

    step_started = time.perf_counter()
    with Image.open(input_path) as source:
        source = source.convert("RGB")
        original_size = source.size
        # Keep CPU inference responsive on small hosted instances. The alpha
        # result is scaled back to the upload dimensions below.
        source.thumbnail((512, 512), Image.Resampling.LANCZOS)
        prepared = io.BytesIO()
        source.save(prepared, format="PNG", optimize=True)
    print(f"step=prepare_image duration_ms={int((time.perf_counter() - step_started) * 1000)}", file=sys.stderr, flush=True)

    step_started = time.perf_counter()
    result_bytes = remove(prepared.getvalue(), session=get_session(), alpha_matting=False)
    print(f"step=model_inference duration_ms={int((time.perf_counter() - step_started) * 1000)}", file=sys.stderr, flush=True)

    step_started = time.perf_counter()
    img = Image.open(io.BytesIO(result_bytes)).convert("RGBA")
    if img.size != original_size:
        img = img.resize(original_size, Image.Resampling.LANCZOS)

    if out_format in ("jpg", "jpeg"):
        bg = Image.new("RGBA", img.size, bg_hex)
        bg.paste(img, (0, 0), img)
        bg.convert("RGB").save(output_path, format="JPEG", quality=95)
    elif out_format == "webp":
        img.save(output_path, format="WEBP", quality=95, lossless=True)
    else:
        img.save(output_path, format="PNG")
    print(f"step=write_output duration_ms={int((time.perf_counter() - step_started) * 1000)}", file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
