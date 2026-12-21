import json
import sys
from faster_whisper import WhisperModel

def main() -> None:
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Missing audio path"}))
        sys.exit(1)

    audio_path = sys.argv[1]
    lang = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != "auto" else None

    model = WhisperModel("tiny", device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        audio_path,
        language=lang,
        beam_size=1,
        vad_filter=True,
        initial_prompt="សូមសរសេរជាភាសាខ្មែរ។" if lang == "km" else None,
    )
    text = " ".join(seg.text.strip() for seg in segments).strip()

    print(json.dumps({
        "text": text,
        "language": info.language,
        "duration": info.duration,
    }))


if __name__ == "__main__":
    main()
