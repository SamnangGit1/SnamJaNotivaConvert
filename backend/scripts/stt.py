import json
import sys
import time

from stt_runtime import transcribe


def main() -> None:
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Missing audio path"}))
        sys.exit(1)
    lang = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != "auto" else None
    started = time.perf_counter()
    try:
        result = transcribe(sys.argv[1], lang)
        print(json.dumps(result, ensure_ascii=False))
    finally:
        print(f"step=total duration_ms={int((time.perf_counter() - started) * 1000)}", file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
