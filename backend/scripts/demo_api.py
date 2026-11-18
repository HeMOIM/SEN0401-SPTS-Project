"""Run the API of the demo with fictional apps (seed it first with scripts/seed_demo.py).

    python scripts/demo_api.py [--var DIR] [--host 127.0.0.1] [--port 8001]

It is the normal ClauseTrail API with DEMO_MODE on and the demo's own database, graph, website state,
agreed list, IRI base, replay model and contract (see clausetrail/demo/env.py). The web app reaches it
under /demo-api (vite proxies /demo-api -> this port's /api).
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))


def main() -> None:
    from clausetrail.demo.env import DEFAULT_VAR, demo_environment, read_record

    ap = argparse.ArgumentParser(description="Run the ClauseTrail demo API.")
    ap.add_argument("--var", default=str(DEFAULT_VAR))
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8001)
    args = ap.parse_args()

    var = Path(args.var).resolve()
    os.environ.update(demo_environment(var, read_record(var), args.port))

    import uvicorn

    uvicorn.run("clausetrail.api.app:app", host=args.host, port=args.port, log_level="info")


if __name__ == "__main__":
    main()
