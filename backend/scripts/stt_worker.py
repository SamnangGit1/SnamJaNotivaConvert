"""Long-lived line-protocol worker to keep the local Whisper model loaded."""

import json
import sys
import time

from stt_runtime import get_model, transcribe


def main() -> None:
    try:
        get_model()
        print(json.dumps({"type": "ready"}), flush=True)
    except Exception as error:
        print(json.dumps({"type": "startup_error", "error": str(error)}), flush=True)
        raise

    for line in sys.stdin:
        started = time.perf_counter()
        request = {}
        try:
            request = json.loads(line)
            language = request.get("language")
            result = transcribe(request["audioPath"], language if language != "auto" else None)
            response = {"id": request["id"], **result}
        except Exception as error:
            response = {"id": request.get("id"), "error": str(error)}
            print(f"step=request error={error!r}", file=sys.stderr, flush=True)
        print(json.dumps(response, ensure_ascii=False), flush=True)
        print(f"step=worker_request duration_ms={int((time.perf_counter() - started) * 1000)}", file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
