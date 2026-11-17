"""The agreed service list (services_agreed.csv, signed off with the customer).

Capture work is limited to these services and to policy URLs on their own domains.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlparse

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import Settings, get_settings
from .models import Service, utcnow


class NotAgreed(ValueError):
    """Raised when someone tries to track a service or URL outside the agreed list."""


@dataclass(frozen=True)
class AgreedService:
    service_id: int
    slug: str
    name: str
    category: str
    allowed_domains: tuple[str, ...]
    policy_urls: tuple[str, ...] = field(default_factory=tuple)

    def url_allowed(self, url: str) -> bool:
        parsed = urlparse(url)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            return False
        host = parsed.hostname.lower()
        return any(host == d or host.endswith("." + d) for d in self.allowed_domains)


def load_agreed(path: Path | None = None) -> dict[str, AgreedService]:
    path = path or get_settings().agreed_services_csv
    agreed: dict[str, AgreedService] = {}
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            svc = AgreedService(
                service_id=int(row["service_id"]),
                slug=row["slug"].strip(),
                name=row["name"].strip(),
                category=row.get("category", "").strip(),
                allowed_domains=tuple(d.strip().lower() for d in row["allowed_domains"].split() if d.strip()),
                policy_urls=tuple(u.strip() for u in row["policy_urls"].split() if u.strip()),
            )
            agreed[svc.slug] = svc
    return agreed


def find_agreed(identifier: str, agreed: dict[str, AgreedService]) -> AgreedService | None:
    key = identifier.strip().lower()
    if key in agreed:
        return agreed[key]
    for svc in agreed.values():
        if svc.name.lower() == key:
            return svc
    return None


def add_service(
    session: Session,
    identifier: str,
    policy_urls: list[str] | None = None,
    settings: Settings | None = None,
) -> Service:
    """Add (or re-activate) a service. Refuses anything that is not on the agreed list."""
    settings = settings or get_settings()
    agreed = load_agreed(settings.agreed_services_csv)
    entry = find_agreed(identifier, agreed)
    if entry is None:
        raise NotAgreed(
            f"'{identifier}' is not on the agreed service list (services_agreed.csv); "
            "new services must be agreed with the customer first."
        )
    urls = [u.strip() for u in (policy_urls or list(entry.policy_urls)) if u.strip()]
    if not urls:
        raise NotAgreed("At least one policy URL is required.")
    bad = [u for u in urls if not entry.url_allowed(u)]
    if bad:
        raise NotAgreed(
            f"Policy URLs must be published by {entry.name} itself ({', '.join(entry.allowed_domains)}): {', '.join(bad)}"
        )

    service = session.get(Service, entry.service_id)
    if service is None:
        service = Service(id=entry.service_id, slug=entry.slug, name=entry.name, category=entry.category)
        session.add(service)
    service.policy_urls = urls
    service.active = True
    service.retired_at = None
    session.flush()
    return service


def retire_service(session: Session, slug: str) -> Service:
    service = session.scalar(select(Service).where(Service.slug == slug))
    if service is None:
        raise KeyError(slug)
    service.active = False
    service.retired_at = utcnow()
    session.flush()
    return service


def services_outside_agreed(session: Session, settings: Settings | None = None) -> list[str]:
    """Objective check: rows in the services table that are not in services_agreed.csv."""
    agreed = load_agreed((settings or get_settings()).agreed_services_csv)
    outside = []
    for svc in session.scalars(select(Service)):
        entry = agreed.get(svc.slug)
        if entry is None or entry.service_id != svc.id:
            outside.append(svc.slug)
    return outside
