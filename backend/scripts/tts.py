import asyncio
import sys
import edge_tts

DEFAULT_VOICES = {
    "km": "km-KH-PisethNeural",
    "en": "en-US-AriaNeural",
}

async def main() -> None:
    if len(sys.argv) < 4:
        print("Usage: tts.py <text_file> <output_mp3> <lang> [speed] [voice]", file=sys.stderr)
        sys.exit(1)

    text_file = sys.argv[1]
    output_path = sys.argv[2]
    lang = sys.argv[3]
    speed = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
    voice = sys.argv[5] if len(sys.argv) > 5 and sys.argv[5] else DEFAULT_VOICES.get(lang, "en-US-AriaNeural")

    with open(text_file, "r", encoding="utf-8") as f:
        text = f.read().strip()

    rate_pct = int(round((speed - 1.0) * 100))
    rate_str = f"{rate_pct:+d}%"

    communicate = edge_tts.Communicate(text, voice, rate=rate_str)
    await communicate.save(output_path)

if __name__ == "__main__":
    asyncio.run(main())
