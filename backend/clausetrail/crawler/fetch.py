"""Polite HTTP fetching of policy pages.

* identifies itself with a bot User-Agent and honours robots.txt
* waits at least ``crawl_min_delay_s`` between requests to the same host
* retries a failed fetch up to 3 times, then gives up (the caller logs and skips)
* falls back to a headless browser when a page renders its text with JavaScript
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from typing import Callable
from urllib import robotparser
from urllib.parse import urlparse

import httpx

from ..config import Settings, get_settings
from .normalise import normalise_html, word_count

log = logging.getLogger(__name__)


class FetchError(Exception):
    pass


@dataclass
class FetchResult:
    url: str
    final_url: str
    status_code: int
    html: str
    rendered_with: str = "http"  # http | headless
    attempts: int = 1


HeadlessRenderer = Callable[[str, str], str]


def playwright_render(url: str, user_agent: str) -> str:  # pragma: no cover - needs a browser
    try:
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        raise FetchError("headless fallback needs `pip install clausetrail[headless]` and `playwright install chromium`") from exc
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            page = browser.new_page(user_agent=user_agent)
            page.goto(url, wait_until="networkidle", timeout=60_000)
            return page.content()
        finally:
            browser.close()


class Fetcher:
    def __init__(
        self,
        settings: Settings | None = None,
        client: httpx.Client | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        headless: HeadlessRenderer | None = playwright_render,
    ) -> None:
        self.settings = settings or get_settings()
        self.client = client or httpx.Client(
            timeout=self.settings.crawl_timeout_s,
            follow_redirects=True,
            headers={"User-Agent": self.settings.user_agent, "Accept-Language": "en"},
        )
        self.sleep = sleep
        self.clock = clock
        self.headless = headless if self.settings.headless_fallback else None
        self._last_hit: dict[str, float] = {}
        self._robots: dict[str, robotparser.RobotFileParser | None] = {}

    # -- where requests go --------------------------------------------------
    def _target(self, url: str) -> str:
        """The address actually requested: the URL itself, or the stand-in site (CRAWL_HOST_OVERRIDE)."""
        override = self.settings.crawl_host_override.rstrip("/")
        if not override:
            return url
        parsed = urlparse(url)
        return f"{override}/{parsed.netloc}{parsed.path or '/'}" + (f"?{parsed.query}" if parsed.query else "")

    def _source(self, url: str, target: str) -> str:
        """The policy URL a response stands for (the stand-in site's address mapped back to the host)."""
        override = self.settings.crawl_host_override.rstrip("/")
        if not override or target == url:
            return target
        if target == self._target(url):
            return url
        if target.startswith(override + "/"):
            host, _, rest = target[len(override) + 1 :].partition("/")
            return f"{urlparse(url).scheme}://{host}/{rest}"
        return target

    # -- politeness ------------------------------------------------------
    def _wait_for_host(self, host: str) -> None:
        last = self._last_hit.get(host)
        if last is not None:
            wait = self.settings.crawl_min_delay_s - (self.clock() - last)
            if wait > 0:
                self.sleep(wait)
        self._last_hit[host] = self.clock()

    def _robots_allows(self, url: str) -> bool:
        if not self.settings.crawl_respect_robots:
            return True
        parsed = urlparse(url)
        base = f"{parsed.scheme}://{parsed.netloc}"
        if base not in self._robots:
            parser: robotparser.RobotFileParser | None = robotparser.RobotFileParser()
            try:
                self._wait_for_host(parsed.netloc)
                resp = self.client.get(self._target(base + "/robots.txt"))
                if resp.status_code >= 400:
                    parser = None  # no robots.txt -> everything allowed
                else:
                    parser.parse(resp.text.splitlines())
            except httpx.HTTPError:
                parser = None
            self._robots[base] = parser
        parser = self._robots[base]
        return True if parser is None else parser.can_fetch(self.settings.user_agent, url)

    # -- fetching --------------------------------------------------------
    def fetch(self, url: str) -> FetchResult:
        if not self._robots_allows(url):
            raise FetchError(f"robots.txt disallows {url}")
        host = urlparse(url).netloc
        retries = self.settings.crawl_retries
        last_error = ""
        for attempt in range(1, retries + 2):  # first try + up to 3 retries
            self._wait_for_host(host)
            try:
                resp = self.client.get(self._target(url))
                if resp.status_code < 400:
                    result = FetchResult(url, self._source(url, str(resp.url)), resp.status_code, resp.text, attempts=attempt)
                    return self._maybe_render(result)
                last_error = f"HTTP {resp.status_code}"
            except httpx.HTTPError as exc:
                last_error = f"{type(exc).__name__}: {exc}"
            log.warning("fetch %s failed (attempt %d): %s", url, attempt, last_error)
            if attempt <= retries:
                self.sleep(min(2 ** attempt, 30))
        raise FetchError(f"{url}: gave up after {retries} retries ({last_error})")

    def _maybe_render(self, result: FetchResult) -> FetchResult:
        if self.headless is None:
            return result
        if word_count(normalise_html(result.html)) >= self.settings.headless_min_words:
            return result
        log.info("%s has little server-rendered text; trying headless browser", result.url)
        try:
            html = self.headless(self._target(result.url), self.settings.user_agent)
        except Exception as exc:  # keep the plain result; caller decides
            log.warning("headless render failed for %s: %s", result.url, exc)
            return result
        return FetchResult(result.url, result.final_url, result.status_code, html, "headless", result.attempts)
