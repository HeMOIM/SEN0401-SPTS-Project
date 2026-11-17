"""Agreed service list enforcement and the state machine."""

from __future__ import annotations

import pytest

from clausetrail.models import IllegalTransition, PolicyVersion, Service, VersionState
from clausetrail.registry import NotAgreed, add_service, retire_service, services_outside_agreed


def test_adding_agreed_service_uses_agreed_urls(session):
    s = add_service(session, "QuickBite")
    assert s.id == 102 and s.slug == "quickbite"
    assert s.policy_urls == ["https://quickbite.example/privacy"]


def test_service_not_on_agreed_list_is_refused(session):
    with pytest.raises(NotAgreed, match="not on the agreed service list"):
        add_service(session, "some-new-app")
    assert session.query(Service).count() == 0


def test_policy_url_must_be_published_by_the_service(session):
    with pytest.raises(NotAgreed, match="must be published by"):
        add_service(session, "quickbite", ["https://quickbite.example.evil.com/privacy"])
    s = add_service(session, "quickbite", ["https://help.quickbite.example/privacy"])
    assert s.policy_urls == ["https://help.quickbite.example/privacy"]


def test_retire_and_objective_count(session):
    add_service(session, "quickbite")
    add_service(session, "streamly")
    retire_service(session, "streamly")
    assert session.get(Service, 103).active is False
    assert services_outside_agreed(session) == []
    session.add(Service(id=999, slug="rogue", name="Rogue", policy_urls=[]))
    session.flush()
    assert services_outside_agreed(session) == ["rogue"]


def test_state_machine_allows_the_documented_paths_only():
    v = PolicyVersion(status=VersionState.CAPTURED.value)
    for s in [VersionState.EXTRACTED, VersionState.INVALID, VersionState.EXTRACTED, VersionState.VALIDATED,
              VersionState.IN_REVIEW, VersionState.APPROVED, VersionState.PUBLISHED, VersionState.ANCHORING,
              VersionState.ANCHOR_PENDING, VersionState.ANCHORING, VersionState.ANCHORED]:
        v.transition(s)
    assert v.state == VersionState.ANCHORED
    for s in VersionState:
        with pytest.raises(IllegalTransition):
            v.transition(s)  # Anchored is final
    with pytest.raises(IllegalTransition):
        PolicyVersion(status=VersionState.CAPTURED.value).transition(VersionState.PUBLISHED)
