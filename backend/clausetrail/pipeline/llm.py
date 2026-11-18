"""LLM access through any OpenAI-compatible chat-completions API.

* temperature 0 and versioned prompt files (PROMPT_VERSION) for reproducible runs
* results are cached by (model, stage, prompt version, input) so unchanged input
  never costs a second call
* segmentation falls back to a second (smaller/open) model when the main API fails
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import time
from importlib import resources
from typing import Protocol

import httpx
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..models import LLMCache

log = logging.getLogger(__name__)

PROMPT_VERSION = "v1"
MAX_RATE_LIMIT_WAIT_S = 65.0  # longest per-minute rate-limit pause the pipeline sits through


class LLMError(Exception):
    pass


def _retry_after(resp: httpx.Response, attempt: int) -> float:
    """Seconds to wait before retrying: the provider's retry-after header, else a short backoff."""
    try:
        wait = float(resp.headers.get("retry-after", ""))
    except ValueError:
        wait = 2.0 * (attempt + 1)
    return max(wait, 0.5)


def load_prompt(name: str) -> str:
    return resources.files("clausetrail.prompts").joinpath(f"{name}.{PROMPT_VERSION}.txt").read_text(encoding="utf-8")


def parse_json(content: str) -> dict:
    text = content.strip()
    fence = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, re.S)
    if fence:
        text = fence.group(1)
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start == -1 or end <= start:
            raise LLMError(f"model did not return JSON: {content[:200]!r}")
        try:
            data = json.loads(text[start : end + 1])
        except json.JSONDecodeError as exc:
            raise LLMError(f"model returned malformed JSON: {exc}") from exc
    if not isinstance(data, dict):
        raise LLMError("model returned JSON that is not an object")
    return data


class LLM(Protocol):
    model_name: str

    def complete_json(
        self,
        stage: str,
        system: str,
        user: str,
        *,
        session: Session | None = None,
        use_cache: bool = True,
        timeout: float | None = None,
        cache_tag: str = "",
    ) -> dict: ...

    def models_used(self) -> str: ...


class OpenAICompatibleLLM:
    def __init__(self, settings: Settings | None = None, transport: httpx.BaseTransport | None = None) -> None:
        self.settings = settings or get_settings()
        self.model_name = self.settings.llm_model
        self._transport = transport
        self._used_fallback_for: set[str] = set()

    # ------------------------------------------------------------------
    def _client(self, base_url: str, api_key: str, timeout: float) -> httpx.Client:
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        return httpx.Client(base_url=base_url.rstrip("/"), headers=headers, timeout=timeout, transport=self._transport)

    def _call(self, base_url: str, api_key: str, model: str, system: str, user: str, timeout: float) -> str:
        body = {
            "model": model,
            "temperature": 0,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "response_format": {"type": "json_object"},
        }
        if self.settings.llm_reasoning_effort:  # reasoning models (e.g. gpt-oss): fewer hidden tokens per call
            body["reasoning_effort"] = self.settings.llm_reasoning_effort
        # background pipeline calls wait out per-minute rate limits; interactive calls (Q&A) cannot
        patient = timeout >= 30
        max_attempts = 8 if patient else 3
        with self._client(base_url, api_key, timeout) as client:
            for attempt in range(max_attempts):
                try:
                    resp = client.post("/chat/completions", json=body)
                except httpx.TimeoutException as exc:
                    raise LLMError(f"{model}: timed out after {timeout}s") from exc
                except httpx.HTTPError as exc:
                    raise LLMError(f"{model}: {exc}") from exc
                if resp.status_code == 400 and "response_format" in body and (
                    "response_format" in resp.text or "json_validate_failed" in resp.text
                ):
                    body.pop("response_format")  # parse_json copes with plain or fenced JSON
                    continue
                if resp.status_code in (429, 500, 502, 503) and attempt < max_attempts - 1:
                    wait = _retry_after(resp, attempt)
                    if wait > MAX_RATE_LIMIT_WAIT_S:  # e.g. a daily token limit: give up now, retry next run
                        raise LLMError(f"{model}: rate limited, provider asks to retry after {wait:.0f}s")
                    if not patient and wait > 2:
                        break
                    time.sleep(wait)
                    continue
                if resp.status_code >= 400:
                    raise LLMError(f"{model}: HTTP {resp.status_code}: {resp.text[:300]}")
                try:
                    return resp.json()["choices"][0]["message"]["content"] or ""
                except (KeyError, IndexError, ValueError) as exc:
                    raise LLMError(f"{model}: unexpected response shape") from exc
        raise LLMError(f"{model}: rate limited")

    @staticmethod
    def _cache_key(model: str, stage: str, system: str, user: str) -> str:
        h = hashlib.sha256()
        for part in (model, stage, PROMPT_VERSION, system, user):
            h.update(part.encode("utf-8"))
            h.update(b"\x1f")
        return h.hexdigest()

    def complete_json(
        self,
        stage: str,
        system: str,
        user: str,
        *,
        session: Session | None = None,
        use_cache: bool = True,
        timeout: float | None = None,
        cache_tag: str = "",
    ) -> dict:
        """``cache_tag`` separates the cache of a retry attempt from the first attempt's answers, so a
        retry gets fresh answers but still resumes where it stopped when a run is cut short."""
        s = self.settings
        timeout = timeout or s.llm_timeout_s
        targets = [(s.llm_base_url, s.llm_api_key, s.llm_model)]
        fallback_stages = {x.strip() for x in s.llm_fallback_stages.split(",") if x.strip()}
        if stage in fallback_stages and s.llm_fallback_model:
            targets.append((s.llm_fallback_base_url or s.llm_base_url, s.llm_fallback_api_key or s.llm_api_key, s.llm_fallback_model))

        errors = []
        for i, (base_url, key, model) in enumerate(targets):
            cache_key = self._cache_key(model, f"{stage}#{cache_tag}" if cache_tag else stage, system, user)
            if session is not None and use_cache:
                hit = session.get(LLMCache, cache_key)
                if hit is not None:
                    return parse_json(hit.response)
            try:
                content = self._call(base_url, key, model, system, user, timeout)
            except LLMError as exc:
                errors.append(str(exc))
                log.warning("LLM %s failed for %s: %s", model, stage, exc)
                continue
            data = parse_json(content)
            if i > 0:
                self._used_fallback_for.add(f"{stage}={model}")
            if session is not None:
                existing = session.get(LLMCache, cache_key)
                if existing is None:
                    session.add(LLMCache(key=cache_key, model=model, stage=stage, prompt_version=PROMPT_VERSION, response=content))
                else:
                    existing.response = content
                session.flush()
            return data
        raise LLMError("; ".join(errors) or "no LLM configured")

    def models_used(self) -> str:
        if not self._used_fallback_for:
            return self.model_name
        return f"{self.model_name} (fallback: {', '.join(sorted(self._used_fallback_for))})"
