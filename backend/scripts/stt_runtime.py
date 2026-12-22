"""Shared local Whisper model and audio transcription helpers."""

import sys
import time
import os
from pathlib import Path

from faster_whisper import WhisperModel

BACKEND_DIR = Path(__file__).resolve().parents[1]
MODEL_HOME = Path(os.environ.get("NOTIVA_STT_MODEL_HOME", BACKEND_DIR / ".models" / "faster-whisper"))
_MODEL = None


def get_model() -> WhisperModel:
    global _MODEL
    if _MODEL is None:
        started = time.perf_counter()
        _MODEL = WhisperModel("tiny", device="cpu", compute_type="int8", download_root=str(MODEL_HOME))
        print(f"step=model_load duration_ms={int((time.perf_counter() - started) * 1000)}", file=sys.stderr, flush=True)
    return _MODEL


def decode_audio(audio_path: str):
    """Decode via PyAV directly for compatibility with older Render PyAV builds."""
    import av
    import numpy as np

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


def transcribe(audio_path: str, lang: str | None) -> dict:
    step_started = time.perf_counter()
    audio = decode_audio(audio_path)
    print(f"step=audio_decode duration_ms={int((time.perf_counter() - step_started) * 1000)}", file=sys.stderr, flush=True)

    step_started = time.perf_counter()
    # Whisper's tiny multilingual model can otherwise romanize short Khmer
    # utterances. A Khmer-script prompt nudges decoding toward the native script.
    prompt = "សូមសរសេរជាអក្សរខ្មែរ។" if lang == "km" else None
    segments, info = get_model().transcribe(
        audio,
        language=lang,
        beam_size=3,
        vad_filter=True,
        initial_prompt=prompt,
        condition_on_previous_text=False,
    )
    text = " ".join(segment.text.strip() for segment in segments).strip()
    print(f"step=transcribe duration_ms={int((time.perf_counter() - step_started) * 1000)}", file=sys.stderr, flush=True)
    return {"text": text, "language": info.language, "duration": info.duration}
