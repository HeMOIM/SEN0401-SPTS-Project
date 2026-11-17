"""Normalisation, hashing and capture (crawler) behaviour."""

from __future__ import annotations

import httpx
import pytest

from clausetrail.config import get_settings
from clausetrail.crawler.capture import capture_snapshot, crawl_service
from clausetrail.crawler.fetch import Fetcher, FetchError
from clausetrail.crawler.normalise import normalise_html, sha256_hex
from clausetrail.models import CrawlRun, PolicyVersion
from clausetrail.registry import add_service

POLICY_BODY = "".join(f"<p>We use your email address to send receipts and service notices, rule {i}.</p>" for i in range(20))


def page(footer_date: str, body: str = POLICY_BODY) -> str:
    return f"""<!doctype html><html><head><title>Privacy</title><script>var t = "{footer_date}";</script></head>
    <body><header><nav><a href="/">Home</a></nav></header>
    <div id="cookie-banner">We use cookies. <button>OK</button></div>
    <main><h1>Privacy Policy</h1>{body}</main>
    <footer><p>&copy; ChatterBox Inc. Page generated {footer_date}</p></footer></body></html>"""


def test_footer_date_change_hashes_the_same():
    """Boundary scenario: a changed date in the footer must not create a new version."""
    a, b = normalise_html(page("2026-10-01")), normalise_html(page("2026-11-17"))
    assert a == b
    assert sha256_hex(a) == sha256_hex(b)
    assert "2026" not in a and "cookies" not in a and "Home" not in a
    assert a.startswith("Privacy Policy\nWe use your email address")


def test_normalisation_is_idempotent_and_unicode_stable():
    html = "<main><p>Caf\u00e9\u00a0\u00a0data  is\tkept</p><p>\uff21\uff22</p></main>"
    text = normalise_html(html)
    assert text == "Café data is kept\nAB"
    from clausetrail.crawler.normalise import normalise_text

    assert normalise_text(text) == text


def _fetcher(handler, **overrides):
    settings = get_settings().model_copy(update={"crawl_min_delay_s": 0.0, "crawl_respect_robots": False, "headless_fallback": False, **overrides})
    client = httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True)
    return Fetcher(settings=settings, client=client, sleep=lambda s: None, headless=None)


def test_new_version_only_when_hash_differs(session, env):
    svc = add_service(session, "quickbite")
    pages = {"html": page("2026-10-01")}

    def handler(request):
        return httpx.Response(200, text=pages["html"])

    fetcher = _fetcher(handler)
    first = crawl_service(session, svc, fetcher)
    assert len(first.new_versions) == 1 and first.new_versions[0].version_no == 1

    pages["html"] = page("2026-11-17")  # footer only
    second = crawl_service(session, svc, fetcher)
    assert second.new_versions == [] and second.unchanged == ["https://quickbite.example/privacy"]

    pages["html"] = page("2026-11-17", POLICY_BODY + "<p>We now share your precise location with delivery partners.</p>")
    third = crawl_service(session, svc, fetcher)
    assert [v.version_no for v in third.new_versions] == [2]
    assert session.query(PolicyVersion).count() == 2


def test_fetch_retries_three_times_then_logs_and_skips(session, env):
    svc = add_service(session, "quickbite")
    calls = []

    def handler(request):
        calls.append(request.url)
        return httpx.Response(503)

    fetcher = _fetcher(handler)
    with pytest.raises(FetchError):
        fetcher.fetch("https://quickbite.example/privacy")
    assert len(calls) == 4  # first try + 3 retries

    calls.clear()
    outcome = crawl_service(session, svc, fetcher)
    assert outcome.skipped == ["https://quickbite.example/privacy"]
    assert outcome.run.outcome == "failed"
    assert "gave up after 3 retries" in outcome.run.log
    assert session.query(PolicyVersion).count() == 0


def test_rate_limit_waits_between_requests_to_same_host():
    waits = []
    now = [0.0]
    settings = get_settings().model_copy(update={"crawl_min_delay_s": 5.0, "crawl_respect_robots": False, "headless_fallback": False})
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, text=page("x"))))
    f = Fetcher(settings=settings, client=client, sleep=lambda s: waits.append(s), clock=lambda: now[0], headless=None)
    f.fetch("https://a.example/1")
    f.fetch("https://a.example/2")
    assert waits and waits[0] == pytest.approx(5.0)


def test_robots_txt_is_honoured(env):
    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(200, text="User-agent: *\nDisallow: /private\n")
        return httpx.Response(200, text=page("x"))

    f = _fetcher(handler, crawl_respect_robots=True)
    with pytest.raises(FetchError, match="robots.txt"):
        f.fetch("https://a.example/private/policy")
    assert f.fetch("https://a.example/policy").status_code == 200


def test_headless_fallback_for_javascript_pages(env):
    settings = get_settings().model_copy(update={"crawl_min_delay_s": 0.0, "crawl_respect_robots": False, "headless_fallback": True})
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, text="<html><body><div id=root></div></body></html>")))
    rendered = []

    def headless(url, ua):
        rendered.append(url)
        return page("x")

    f = Fetcher(settings=settings, client=client, sleep=lambda s: None, headless=headless)
    result = f.fetch("https://a.example/policy")
    assert rendered == ["https://a.example/policy"]
    assert result.rendered_with == "headless" and "email address" in normalise_html(result.html)


def test_redirect_off_domain_is_refused(session, env):
    svc = add_service(session, "quickbite")

    def handler(request):
        if request.url.host == "quickbite.example":
            return httpx.Response(302, headers={"Location": "https://tracker.other.example/policy"})
        return httpx.Response(200, text=page("x"))

    outcome = crawl_service(session, svc, _fetcher(handler))
    assert outcome.skipped and "redirected off" in outcome.run.log


def test_manual_snapshot_upload(session, env):
    svc = add_service(session, "quickbite")
    v = capture_snapshot(session, svc, "https://quickbite.example/privacy", page("2026-11-17"))
    assert v is not None and v.version_no == 1
    assert session.get(CrawlRun, v.crawl_run_id).trigger == "snapshot"
    assert capture_snapshot(session, svc, "https://quickbite.example/privacy", page("2026-12-01")) is None
    with pytest.raises(ValueError):
        capture_snapshot(session, svc, "https://evil.example/privacy", page("x"))
