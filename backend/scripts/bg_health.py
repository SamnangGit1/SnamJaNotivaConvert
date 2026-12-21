"""Report dependency and model-file readiness without downloading weights."""

import json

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
except Exception as error:
    print(json.dumps({
        "available": False,
        "dependenciesInstalled": False,
        "model": "u2netp",
        "modelFileAvailable": False,
        "error": str(error)[:240],
    }))
