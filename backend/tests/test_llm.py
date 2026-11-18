"""OpenAI-compatible LLM client: request shape, rate limits, JSON fallback and the segmentation fallback model."""

from __future__ import annotations

import json

import httpx
import pytest

from clausetrail.config import Settings
from clausetrail.pipeline import llm as llm_mod
from clausetrail.pipeline.llm import LLMError, OpenAICompatibleLLM


def settings(**kw) -> Settings:
    base = dict(llm_base_url="https://llm.test/v1", llm_api_key="k", llm_model="main-model")
    base.update(kw)
    return Settings(_env_file=None, **base)


def ok(content: dict) -> httpx.Response:
    return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(content)}}]})


@pytest.fixture
def no_sleep(monkeypatch):
    slept = []
    monkeypatch.setattr(llm_mod.time, "sleep", lambda s: slept.append(s))
    return slept


def test_request_is_deterministic_json_with_optional_reasoning_effort():
    seen = []

    def handler(req):
        seen.append(json.loads(req.content))
        return ok({"clauses": []})

    client = OpenAICompatibleLLM(settings(llm_reasoning_effort="low"), transport=httpx.MockTransport(handler))
    assert client.complete_json("segment", "sys", "text") == {"clauses": []}
    body = seen[0]
    assert body["temperature"] == 0 and body["response_format"] == {"type": "json_object"}
    assert body["reasoning_effort"] == "low" and body["model"] == "main-model"

    seen.clear()
    OpenAICompatibleLLM(settings(), transport=httpx.MockTransport(handler)).complete_json("segment", "sys", "text")
    assert "reasoning_effort" not in seen[0]


def test_pipeline_call_waits_out_rate_limit_using_retry_after(no_sleep):
    calls = []

    def handler(req):
        calls.append(1)
        if len(calls) < 3:
            return httpx.Response(429, headers={"retry-after": "7"}, json={"error": "rate limited"})
        return ok({"results": []})

    client = OpenAICompatibleLLM(settings(), transport=httpx.MockTransport(handler))
    assert client.complete_json("classify", "sys", "x", timeout=120) == {"results": []}
    assert no_sleep == [7.0, 7.0]


def test_interactive_call_does_not_wait_on_a_long_rate_limit(no_sleep):
    handler = lambda req: httpx.Response(429, headers={"retry-after": "30"}, json={"error": "rate limited"})  # noqa: E731
    client = OpenAICompatibleLLM(settings(), transport=httpx.MockTransport(handler))
    with pytest.raises(LLMError, match="rate limited"):
        client.complete_json("answer", "sys", "q", timeout=3.5)
    assert no_sleep == []


def test_daily_limit_fails_fast_so_the_next_run_retries(no_sleep):
    handler = lambda req: httpx.Response(429, headers={"retry-after": "3600"}, json={"error": "tokens per day"})  # noqa: E731
    client = OpenAICompatibleLLM(settings(), transport=httpx.MockTransport(handler))
    with pytest.raises(LLMError, match="retry after 3600s"):
        client.complete_json("classify", "sys", "x", timeout=120)
    assert no_sleep == []


def test_json_validate_failure_retries_without_response_format():
    bodies = []

    def handler(req):
        body = json.loads(req.content)
        bodies.append(body)
        if "response_format" in body:
            return httpx.Response(400, json={"error": {"code": "json_validate_failed", "message": "Failed to validate JSON"}})
        return httpx.Response(200, json={"choices": [{"message": {"content": '```json\n{"clauses": ["a"]}\n```'}}]})

    client = OpenAICompatibleLLM(settings(), transport=httpx.MockTransport(handler))
    assert client.complete_json("segment", "sys", "text") == {"clauses": ["a"]}
    assert "response_format" in bodies[0] and "response_format" not in bodies[1]


def test_segmentation_falls_back_to_the_second_model():
    def handler(req):
        body = json.loads(req.content)
        if body["model"] == "main-model":
            return httpx.Response(401, json={"error": "bad key"})
        return ok({"clauses": ["x"]})

    client = OpenAICompatibleLLM(settings(llm_fallback_model="small-model"), transport=httpx.MockTransport(handler))
    assert client.complete_json("segment", "sys", "text") == {"clauses": ["x"]}
    assert client.models_used() == "main-model (fallback: segment=small-model)"
    with pytest.raises(LLMError):  # classification has no fallback model
        client.complete_json("classify", "sys", "text")


def test_fallback_stages_are_configurable():
    def handler(req):
        if json.loads(req.content)["model"] == "main-model":
            return httpx.Response(401, json={"error": "bad key"})
        return ok({"results": []})

    client = OpenAICompatibleLLM(settings(llm_fallback_model="small-model", llm_fallback_stages="segment,classify"), transport=httpx.MockTransport(handler))
    assert client.complete_json("classify", "sys", "text") == {"results": []}


def test_retry_attempt_has_its_own_cache_and_resumes_from_it(session):
    """A retry must not reuse the first attempt's answers, but a cut-short retry must not start over."""
    calls = []

    def handler(req):
        calls.append(1)
        return ok({"n": len(calls)})

    client = OpenAICompatibleLLM(settings(), transport=httpx.MockTransport(handler))
    assert client.complete_json("segment", "sys", "chunk", session=session) == {"n": 1}
    assert client.complete_json("segment", "sys", "chunk", session=session) == {"n": 1}  # first attempt: cached
    assert client.complete_json("segment", "sys", "chunk", session=session, cache_tag="attempt2") == {"n": 2}  # fresh
    assert client.complete_json("segment", "sys", "chunk", session=session, cache_tag="attempt2") == {"n": 2}  # resumed
    assert len(calls) == 2
