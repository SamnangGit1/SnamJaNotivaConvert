import json
import os
import subprocess
import sys
import tempfile
import wave
import numpy as np
from faster_whisper import WhisperModel

os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"


def decode_with_ffmpeg(audio_path: str) -> np.ndarray:
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav_path = tmp.name

    try:
        subprocess.run(
            ["ffmpeg", "-y", "-i", audio_path, "-ar", "16000", "-ac", "1", "-f", "wav", wav_path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=True,
        )
        with wave.open(wav_path, "rb") as wf:
            frames = wf.readframes(wf.getnframes())
            audio = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
            return audio
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)


def main() -> None:
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Missing audio path"}))
        sys.exit(1)

    audio_path = sys.argv[1]
    lang = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != "auto" else None

    audio = decode_with_ffmpeg(audio_path)
    model = WhisperModel("tiny", device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        audio,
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
