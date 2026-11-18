"""The demo with fictional apps: replay model, demo website, seed/reset and the demo-only endpoints.

Everything here runs only when it is asked for (LLM_PROVIDER=demo, DEMO_MODE=true or the seed script);
the live tracker never imports it. The content lives in backend/demo/ (see backend/demo/content.py).
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from ..config import Settings, get_settings

MODEL_NAME = "clausetrail-demo-replay"


@lru_cache
def _load(path: str) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def load_fixture(settings: Settings | None = None) -> dict:
    """backend/demo/fixture.json: the fictional apps, every version of their pages and every clause."""
    return _load(str((settings or get_settings()).demo_dir / "fixture.json"))


def find_document(fixture: dict, slug: str, doc: str) -> tuple[dict, dict] | None:
    for app in fixture["apps"]:
        if app["slug"] == slug:
            for d in app["documents"]:
                if d["doc"] == doc:
                    return app, d
    return None


def document_for_url(fixture: dict, url: str) -> tuple[dict, dict] | None:
    for app in fixture["apps"]:
        for d in app["documents"]:
            if d["url"] == url:
                return app, d
    return None
