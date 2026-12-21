"""Shared, deployment-safe U2-Net runtime configuration."""

import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
MODEL_NAME = os.environ.get("NOTIVA_BG_MODEL", "u2netp")
MODEL_HOME = Path(os.environ.get("U2NET_HOME", BACKEND_DIR / ".models")).resolve()
MODEL_PATH = MODEL_HOME / "models" / MODEL_NAME / f"{MODEL_NAME}.onnx"
os.environ["U2NET_HOME"] = str(MODEL_HOME)
# PyMatting's optional Numba cache initialization currently fails on Python 3.14.
# The remover uses alpha_matting=False, so JIT compilation is not needed here.
os.environ.setdefault("NUMBA_DISABLE_JIT", "1")

from rembg import new_session  # noqa: E402


def load_session():
    return new_session(MODEL_NAME)
