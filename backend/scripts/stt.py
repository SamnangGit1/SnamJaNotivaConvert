import json
import sys
import av
import numpy as np
from faster_whisper import WhisperModel


def decode_audio(audio_path: str) -> np.ndarray:
    """Decode via PyAV directly for compatibility with older Render PyAV builds."""
    chunks = []
    with av.open(audio_path) as container:
        stream = next((stream for stream in container.streams if stream.type == "audio"), None)
        if stream is None:
            raise ValueError("No audio track found in the uploaded recording")
        resampler = av.AudioResampler(format="fltp", layout="mono", rate=16000)
        for frame in container.decode(stream):
            for converted in resampler.resample(frame):
                chunks.append(converted.to_ndarray().reshape(-1))
        for converted in resampler.resample(None):
            chunks.append(converted.to_ndarray().reshape(-1))
    if not chunks:
        raise ValueError("The uploaded recording contains no readable audio")
    return np.concatenate(chunks).astype(np.float32, copy=False)

def main() -> None:
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Missing audio path"}))
        sys.exit(1)

    audio_path = sys.argv[1]
    lang = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != "auto" else None

    model = WhisperModel("tiny", device="cpu", compute_type="int8")
    audio = decode_audio(audio_path)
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
