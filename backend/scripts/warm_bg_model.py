"""Download and load the configured rembg model during Render's build."""

import sys
import time

started = time.perf_counter()
from bg_runtime import MODEL_NAME, MODEL_PATH, load_session


load_session()
print(f"step=background_model_load duration_ms={int((time.perf_counter() - started) * 1000)}", file=sys.stderr, flush=True)
if not MODEL_PATH.is_file():
    raise RuntimeError(f"Model session loaded but weights are missing: {MODEL_PATH}")
print(f"Ready: {MODEL_NAME} ({MODEL_PATH.stat().st_size} bytes) at {MODEL_PATH}")
