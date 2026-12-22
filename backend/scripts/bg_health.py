"""Report dependency and model-file readiness without downloading weights."""

import json
import sys
import time

started = time.perf_counter()
try:
    from bg_runtime import MODEL_NAME, MODEL_PATH

    ready = MODEL_PATH.is_file()
    print(json.dumps({
        "available": ready,
        "dependenciesInstalled": True,
        "model": MODEL_NAME,
        "modelFileAvailable": ready,
        "modelFileBytes": MODEL_PATH.stat().st_size if ready else 0,
        "error": None if ready else "Model weights are missing. Redeploy the backend with its model warm-up build step.",
    }))
    print(f"step=background_health duration_ms={int((time.perf_counter() - started) * 1000)}", file=sys.stderr, flush=True)
except Exception as error:
    print(f"step=background_health duration_ms={int((time.perf_counter() - started) * 1000)} error={error!r}", file=sys.stderr, flush=True)
    print(json.dumps({
        "available": False,
        "dependenciesInstalled": False,
        "model": "u2netp",
        "modelFileAvailable": False,
        "error": str(error)[:240],
    }))
