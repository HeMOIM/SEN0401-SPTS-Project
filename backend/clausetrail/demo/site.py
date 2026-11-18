"""The demo website: the fictional apps' policy pages, served by the demo API process.

``/api/demo-site/<host>/<path>`` renders the page for the step the website is at (one JSON state file
next to the demo database), ``/api/demo-site/<host>/robots.txt`` its robots.txt. The crawler reaches it
through CRAWL_HOST_OVERRIDE, so https://quickbite.example/privacy is fetched, normalised, hashed and
de-duplicated by the real crawler code. Page chrome (header, navigation, footer with its date) is the
kind the normaliser drops, which is what the QuickBite "footer date only" step demonstrates.
"""

from __future__ import annotations

import html
import json
import os
from datetime import datetime, timezone
from pathlib import Path

from ..config import Settings, get_settings
from . import find_document, load_fixture

SITE_PREFIX = "/api/demo-site"
DEFAULT_ROBOTS = "User-agent: *\nAllow: /\n"


def seed_steps(fixture: dict) -> dict[str, int]:
    """The step every page shows once the seed has run (the last step its seed crawls used)."""
    steps: dict[str, int] = {}
    for app in fixture["apps"]:
        for doc in app["documents"]:
            steps[f"{app['slug']}/{doc['doc']}"] = 1
        for event in app["seed"]:
            for doc, step in event["steps"].items():
                steps[f"{app['slug']}/{doc}"] = step
    return steps


def render_page(app: dict, doc: dict, step: dict) -> str:
    e = html.escape
    nav = " ".join(
        f'<a href="{e(d["path"].lstrip("/"))}">{e(d["docName"])}</a>' for d in app["documents"]
    )
    body = []
    for section in step["sections"]:
        if section["heading"]:
            body.append(f"<h2>{e(section['heading'])}</h2>")
        clauses = {c["key"]: c["text"] for c in step["clauses"]}
        for item in section["items"]:
            text = clauses[item["clause"]] if "clause" in item else item["text"]
            body.append(f"<p>{e(text)}</p>")
    return (
        "<!doctype html>\n"
        f'<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        f'<meta name="robots" content="noindex"><title>{e(doc["title"])}</title>'
        "<style>body{font:17px/1.6 system-ui,sans-serif;max-width:46rem;margin:0 auto;padding:1rem 1.25rem;color:#16191c}"
        "header,footer{color:#5b6166;font-size:14px}header p{background:#f0f2ef;padding:.5rem .75rem;border-left:4px solid #16191c}"
        "h1{font-size:2rem;line-height:1.2}h2{font-size:1.25rem;margin-top:2rem}nav a{margin-right:1rem}</style></head>\n"
        "<body>\n"
        f'<header><nav><strong>{e(app["name"])}</strong> {nav}</nav>'
        f"<p>Fictional company made up for the ClauseTrail demo. This is not a real service or a real company's policy.</p></header>\n"
        f'<main><article><h1>{e(doc["title"])}</h1>\n' + "\n".join(body) + "\n</article></main>\n"
        f'<footer>&copy; 2026 {e(app["company"])} &middot; Page updated {e(step["footer"])}</footer>\n'
        "</body></html>\n"
    )


def site_response(fixture: dict, steps: dict[str, int], host: str, path: str) -> tuple[int, str, str]:
    """(status, body, media type) for a request to the demo website."""
    app = next((a for a in fixture["apps"] if a["host"] == host.lower()), None)
    if app is None:
        return 404, "No fictional app lives at this address.\n", "text/plain"
    if path == "robots.txt":
        return 200, app.get("robots") or DEFAULT_ROBOTS, "text/plain"
    doc = next((d for d in app["documents"] if d["path"].lstrip("/") == path.strip("/")), None)
    if doc is None:
        return 404, "Page not found.\n", "text/plain"
    step_no = steps.get(f"{app['slug']}/{doc['doc']}", 1)
    return 200, render_page(app, doc, doc["steps"][step_no - 1]), "text/html; charset=utf-8"


class DemoSite:
    """The website's state: which step every page shows, kept in a small JSON file."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.fixture = load_fixture(self.settings)
        self.path = Path(self.settings.demo_site_state)

    def steps(self) -> dict[str, int]:
        steps = seed_steps(self.fixture)
        if self.path.exists():
            saved = json.loads(self.path.read_text(encoding="utf-8")).get("steps", {})
            steps.update({k: int(v) for k, v in saved.items() if k in steps})
        return steps

    def save(self, steps: dict[str, int]) -> None:
        save_steps(self.path, steps)

    def advance(self, slug: str, doc: str) -> int:
        """The website publishes its next prepared version of a page; returns the new step."""
        found = find_document(self.fixture, slug, doc)
        if found is None:
            raise KeyError(f"{slug}/{doc}")
        steps = self.steps()
        key = f"{slug}/{doc}"
        if steps[key] >= len(found[1]["steps"]):
            raise ValueError("No further version of this page is prepared.")
        steps[key] += 1
        self.save(steps)
        return steps[key]

    def pages(self) -> list[dict]:
        steps = self.steps()
        out = []
        for app in self.fixture["apps"]:
            robots = app.get("robots") or DEFAULT_ROBOTS
            for doc in app["documents"]:
                no = steps[f"{app['slug']}/{doc['doc']}"]
                current = doc["steps"][no - 1]
                following = doc["steps"][no] if no < len(doc["steps"]) else None
                out.append({
                    "slug": app["slug"],
                    "appName": app["name"],
                    "doc": doc["doc"],
                    "docName": doc["docName"],
                    "url": doc["url"],
                    "sitePath": f"/demo-site/{app['host']}{doc['path']}",
                    "blockedByRobots": f"Disallow: {doc['path']}" in robots,
                    "step": no,
                    "steps": len(doc["steps"]),
                    "label": current["label"],
                    "description": current["description"],
                    "next": {"step": following["step"], "label": following["label"], "description": following["description"]} if following else None,
                })
        return out


def save_steps(path: Path, steps: dict[str, int]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps({"steps": steps, "savedAt": datetime.now(timezone.utc).isoformat()}, indent=1) + "\n", encoding="utf-8")
    os.replace(tmp, path)
