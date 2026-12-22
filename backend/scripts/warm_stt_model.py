"""Download the local transcription model during the Render build."""

import time

from stt_runtime import get_model

started = time.perf_counter()
get_model()
print(f"step=warm_stt_model duration_ms={int((time.perf_counter() - started) * 1000)}")
