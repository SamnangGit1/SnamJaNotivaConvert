"""Fast background dependency and model-file readiness check.

Do not import rembg here: importing onnxruntime can take several seconds on
small production instances. The removal worker validates runtime imports when
it processes an image.
"""

import importlib.util
import json
import os
import sys
import time
from pathlib import Path

started = time.perf_counter()
backend_dir = Path(__file__).resolve().parents[1]
model_name = os.environ.get("NOTIVA_BG_MODEL", "u2netp")
model_home = Path(os.environ.get("U2NET_HOME", backend_dir / ".models")).resolve()
model_path = model_home / "models" / model_name / f"{model_name}.onnx"

try:
    dependencies_installed = all(importlib.util.find_spec(name) is not None for name in ("rembg", "onnxruntime"))
    model_ready = model_path.is_file()
    error = None
    if not dependencies_installed:
        error = "Background removal dependencies are not installed in the configured Python environment."
    elif not model_ready:
        error = "Model weights are missing. Redeploy the backend with its model warm-up build step."
    print(json.dumps({
        "available": dependencies_installed and model_ready,
        "dependenciesInstalled": dependencies_installed,
        "model": model_name,
        "modelFileAvailable": model_ready,
        "modelFileBytes": model_path.stat().st_size if model_ready else 0,
        "error": error,
    }))
    print(f"step=background_health duration_ms={int((time.perf_counter() - started) * 1000)}", file=sys.stderr, flush=True)
except Exception as error:
    print(json.dumps({
        "available": False,
        "dependenciesInstalled": False,
        "model": model_name,
        "modelFileAvailable": False,
        "error": str(error)[:240],
    }))
    print(f"step=background_health duration_ms={int((time.perf_counter() - started) * 1000)} error={error!r}", file=sys.stderr, flush=True)
