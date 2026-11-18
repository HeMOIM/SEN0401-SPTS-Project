"""Grounded Q&A: nominal and absent scenarios, citation checker, latency."""

from __future__ import annotations

import time
from datetime import date

import pytest

from clausetrail.qa.answer import DISCLAIMER, answer_question
from clausetrail.qa.citations import NO_SUPPORTED_CHANGE, check_answer, split_sentences
from clausetrail.qa.retrieve import match_concepts, parse_since

from fakes import FakeLLM
from seed import quickbite_texts, seed_service

TODAY = date(2026, 11, 17)


def test_nominal_location_question(chatterbox_service, session, store):
    """Nominal scenario: v6 -> v7, location shared with advertising partners, cites v7-c41, links v7's tx."""
    started = time.perf_counter()
    res = answer_question(session, store, chatterbox_service, "What changed about my location data since September?", FakeLLM(), today=TODAY)
    elapsed = time.perf_counter() - started

    assert res.supported
    assert "v7-c41" in res.answer
    assert [c.as_dict()["newClause"]["id"] for c in res.changes] == ["v7-c41"]
    change = res.changes[0]
    assert change.change_type == "added"
    assert "advertising partners" in change.new["text"]
    v7 = next(v for v in res.versions if v["versionNo"] == 7)
    assert v7["anchorTx"] and v7["anchorUrl"].startswith("https://sepolia.etherscan.io/tx/0x")
    assert {v["versionNo"] for v in res.versions} == {6, 7}
    assert res.disclaimer == DISCLAIMER and "not legal advice" in res.disclaimer
    assert elapsed < 5.0


def test_location_question_without_date_reads_whole_history(chatterbox_service, session, store):
    res = answer_question(session, store, chatterbox_service, "what changed about my location?", FakeLLM(), today=TODAY)
    assert res.supported and "v7-c41" in res.answer
    assert {v["versionNo"] for v in res.versions} == {4, 5, 6, 7}


def test_range_reports_each_change_in_the_version_that_made_it(chatterbox_service, session, store):
    """Retention went 30 -> 90 days in v5 and 90 -> 180 in v7: each change is cited by its own version."""
    from clausetrail.qa.retrieve import retrieve

    r = retrieve(session, store, chatterbox_service, "What changed?", since=date(2026, 6, 1), today=TODAY)
    assert [(p.old.version_no, p.new.version_no) for p in r.pairs] == [(4, 5), (5, 6), (6, 7)]
    modified = sorted({i.new.clause_id.split("-")[0] for i in r.items if i.change_type == "modified" and i.new and "messages for" in i.new.text})
    assert modified == ["v5", "v7"]

    no_date = retrieve(session, store, chatterbox_service, "What changed?", today=TODAY)
    assert [(p.old.version_no, p.new.version_no) for p in no_date.pairs] == [(4, 5), (5, 6), (6, 7)]
    late = retrieve(session, store, chatterbox_service, "What changed?", since=date(2026, 9, 1), today=TODAY)
    assert [(p.old.version_no, p.new.version_no) for p in late.pairs] == [(6, 7)]


def test_seed_pair_differs_in_location_retention_and_contact(chatterbox_service, session, store):
    res = answer_question(session, store, chatterbox_service, "What changed since version 6?", FakeLLM(), today=TODAY)
    kinds = {(c.change_type, (c.new or c.old)["id"]) for c in res.changes}
    assert kinds == {("added", "v7-c41"), ("modified", "v7-c42"), ("added", "v7-c45")}


def test_absent_contacts_question(session, store, llm):
    """Absent scenario: no clause about contacts in either version."""
    svc = seed_service(session, store, llm, "quickbite", quickbite_texts())
    res = answer_question(session, store, svc, "Did they start reading my contacts?", FakeLLM())
    assert res.answer == NO_SUPPORTED_CHANGE
    assert not res.supported and res.changes == []
    assert match_concepts("Did they start reading my contacts?") == ["AddressBook"]


@pytest.mark.parametrize("mode", ["uncited", "legal", "hallucinated", "nothing"])
def test_unsupported_drafts_are_replaced(chatterbox_service, session, store, mode):
    res = answer_question(session, store, chatterbox_service, "what changed about my location?", FakeLLM(answer_mode=mode), today=TODAY)
    assert res.answer == NO_SUPPORTED_CHANGE and not res.supported


def test_llm_outage_falls_back_to_quoted_clauses(chatterbox_service, session, store):
    res = answer_question(session, store, chatterbox_service, "what changed about my location?", FakeLLM(fail_stages={"answer"}), today=TODAY)
    assert res.supported and res.generated_by == "extractive"
    assert "approximate location" in res.answer and "[v7-c41]" in res.answer


QUESTIONS = [
    "What changed about my location data?",
    "Do they keep my messages longer now?",
    "What changed since version 6?",
    "Is my phone number used for anything new?",
    "Did anything change about advertising?",
    "Are advertising partners getting more of my data?",
    "What changed about retention?",
    "What changed since September?",
    "Did they add anything about third parties?",
    "What changed about my messages since August 2026?",
    "What is new in the policy?",
    "Did the app change how long it keeps my chats?",
    "Do they share my approximate location?",
    "Did they start using targeted ads?",
    "What changed about my contact details?",
    "What changed since 2026-09-01?",
    "Do advertisers get my location?",
    "What changed about my data since version 5?",
    "Anything new about personalised ads?",
    "What changed recently?",
]


def test_twenty_sample_answers_every_sentence_cited(chatterbox_service, session, store):
    for q in QUESTIONS:
        res = answer_question(session, store, chatterbox_service, q, FakeLLM(), today=TODAY)
        assert res.supported, q
        assert res.sentences and all(s["citations"] for s in res.sentences), q


def test_questions_are_stored_without_user_identifiers_and_purged(chatterbox_service, session, store, env):
    from datetime import timedelta

    from clausetrail.models import Question, utcnow
    from clausetrail.qa.answer import purge_old_questions

    answer_question(session, store, chatterbox_service, "what changed about my location?", FakeLLM(), today=TODAY)
    q = session.query(Question).one()
    assert q.draft_text and q.answer_text and q.supported and q.cited_clauses == ["v7-c41"]
    assert not hasattr(q, "ip_address")
    q.asked_at = utcnow() - timedelta(days=env.question_retention_days + 1)
    session.flush()
    assert purge_old_questions(session) == 1


def test_citation_checker_unit():
    allowed = {"v7-c41", "v6-c42", "v7-c42"}
    ok = check_answer("Location is now shared with advertising partners [v7-c41]. Messages are kept longer [v6-c42, v7-c42].", allowed)
    assert ok.supported and ok.cited == ["v7-c41", "v6-c42", "v7-c42"]
    assert not check_answer("Location is now shared [v7-c41]. That is bad.", allowed).supported
    assert not check_answer("This is unlawful under KVKK [v7-c41].", allowed).supported
    assert not check_answer("They sell contacts [v9-c1].", allowed).supported
    assert split_sentences("- First change [v7-c41].\n- Second change [v7-c42].") == ["First change [v7-c41].", "Second change [v7-c42]."]


def test_parse_since():
    assert parse_since("since September?", date(2026, 11, 17)) == (date(2026, 9, 1), None)
    assert parse_since("since December", date(2026, 11, 17)) == (date(2025, 12, 1), None)
    assert parse_since("since 2026-09-15") == (date(2026, 9, 15), None)
    assert parse_since("since v6") == (None, 6)
    assert parse_since("since 3 Oct 2026") == (date(2026, 10, 3), None)
    assert parse_since("what changed?") == (None, None)
