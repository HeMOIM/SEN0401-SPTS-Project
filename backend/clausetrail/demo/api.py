"""Demo-only endpoints, mounted only when DEMO_MODE=true (404 otherwise).

* ``GET /api/demo-site/{host}/robots.txt`` and ``GET /api/demo-site/{host}/{path}``: the demo website
  (``?download=1`` serves a page as a snapshot file, e.g. the FitTrack terms the crawler may not fetch);
* ``GET /api/operator/demo/site``: every page with its current and next step, the snapshot sample and
  the reset status;
* ``POST /api/operator/demo/site/{slug}/{doc}/next``: the website publishes its next prepared version;
* ``POST /api/operator/demo/reset``: rebuild the seed world (database, graph, website) in the background.
"""

from __future__ import annotations

import logging
import threading

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from fastapi.responses import Response

from ..api.deps import require_operator, settings_dep
from ..config import Settings, get_settings
from ..models import Operator, iso, utcnow
from .site import SITE_PREFIX, DemoSite, site_response

log = logging.getLogger(__name__)

site_router = APIRouter(prefix=SITE_PREFIX, tags=["demo"])
operator_router = APIRouter(prefix="/api/operator/demo", tags=["demo"])

SNAPSHOT_SAMPLE = ("fittrack", "terms")

_reset_lock = threading.Lock()
_reset: dict = {"running": False, "startedAt": None, "endedAt": None, "error": "", "versions": 0}


@site_router.get("/{host}/{path:path}", include_in_schema=False)
def demo_site_page(host: str, path: str, download: bool = Query(default=False), settings: Settings = Depends(settings_dep)) -> Response:
    site = DemoSite(settings)
    code, body, media = site_response(site.fixture, site.steps(), host, path)
    headers = {"Cache-Control": "no-store"}
    if download and code == 200 and path != "robots.txt":
        slug = host.split(".")[0]
        headers["Content-Disposition"] = f'attachment; filename="{slug}-{path.strip("/").replace("/", "-")}-snapshot.html"'
    return Response(body, status_code=code, media_type=media, headers=headers)


def _site_state(settings: Settings) -> dict:
    site = DemoSite(settings)
    pages = site.pages()
    sample = next(p for p in pages if (p["slug"], p["doc"]) == SNAPSHOT_SAMPLE)
    return {
        "pages": pages,
        "snapshotSample": {
            "slug": sample["slug"],
            "appName": sample["appName"],
            "sourceUrl": sample["url"],
            "download": sample["sitePath"] + "?download=1",
            "fileName": f"{sample['slug']}-{sample['doc']}-snapshot.html",
        },
        "reset": dict(_reset),
        "contractAddress": settings.policy_anchor_address or None,
    }


@operator_router.get("/site")
def demo_site_state(op: Operator = Depends(require_operator), settings: Settings = Depends(settings_dep)) -> dict:
    return _site_state(settings)


@operator_router.post("/site/{slug}/{doc}/next")
def demo_site_next(slug: str, doc: str, op: Operator = Depends(require_operator), settings: Settings = Depends(settings_dep)) -> dict:
    site = DemoSite(settings)
    try:
        site.advance(slug, doc)
    except KeyError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"no demo page {slug}/{doc}") from exc
    except ValueError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc
    log.info("demo website: %s/%s now shows its next version (by %s)", slug, doc, op.name)
    return next(p for p in site.pages() if (p["slug"], p["doc"]) == (slug, doc))


def _run_reset() -> None:
    from .world import build_world

    try:
        report = build_world(get_settings(), progress=lambda line: log.info("demo reset: %s", line))
        _reset.update(versions=len(report), error="")
    except Exception as exc:  # pragma: no cover - reported to the presenter
        log.exception("demo reset failed")
        _reset["error"] = str(exc)[:500]
    finally:
        _reset.update(running=False, endedAt=iso(utcnow()))


@operator_router.post("/reset", status_code=status.HTTP_202_ACCEPTED)
def demo_reset(background: BackgroundTasks, op: Operator = Depends(require_operator), settings: Settings = Depends(settings_dep)) -> dict:
    with _reset_lock:
        if _reset["running"]:
            raise HTTPException(status.HTTP_409_CONFLICT, "a reset is already running")
        _reset.update(running=True, startedAt=iso(utcnow()), endedAt=None, error="", versions=0)
    log.info("demo reset requested by %s", op.name)
    background.add_task(_run_reset)
    return {"reset": dict(_reset)}
