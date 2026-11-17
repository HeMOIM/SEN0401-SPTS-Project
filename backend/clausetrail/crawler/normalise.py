"""HTML -> normalised plain text, and the document hash.

The hash is what goes on chain, so normalisation must be deterministic and must
ignore page chrome (navigation, cookie banners, footers with changing dates):
a page whose only difference is the footer date hashes to the same value.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata

from bs4 import BeautifulSoup, Comment, Tag

# Elements that never carry policy text.
_DROP_TAGS = [
    "script", "style", "noscript", "template", "svg", "canvas", "iframe", "object", "embed",
    "header", "footer", "nav", "aside", "form", "button", "select", "input", "dialog", "link", "meta",
]
_DROP_ROLES = {"banner", "navigation", "contentinfo", "search", "dialog", "alertdialog", "complementary"}
# id/class tokens that mark page chrome. Matched against whole tokens split on - and _.
_CHROME_TOKENS = {"footer", "cookie", "cookies", "consent", "navbar", "breadcrumb", "breadcrumbs", "skip", "sitemap", "gdpr-banner"}

_BLOCK_TAGS = {
    "p", "div", "section", "article", "main", "li", "ul", "ol", "dl", "dt", "dd", "table", "tr", "td", "th",
    "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "br", "hr", "address", "figure", "figcaption",
    "details", "summary",
}

_WS = re.compile(r"[ \t\u00a0\u2000-\u200b\u202f\u205f\u3000]+")


def _is_chrome(tag: Tag) -> bool:
    if tag.attrs is None:
        return False
    role = (tag.get("role") or "").lower()
    if role in _DROP_ROLES:
        return True
    if tag.get("aria-hidden") == "true" or tag.has_attr("hidden"):
        return True
    tokens: set[str] = set()
    ident = tag.get("id") or ""
    classes = tag.get("class") or []
    for value in [ident, *classes]:
        tokens.update(t for t in re.split(r"[-_\s]+", str(value).lower()) if t)
    return bool(tokens & _CHROME_TOKENS)


def html_to_text(html: str) -> str:
    soup = BeautifulSoup(html, "lxml")
    for comment in soup.find_all(string=lambda s: isinstance(s, Comment)):
        comment.extract()
    for name in _DROP_TAGS:
        for tag in soup.find_all(name):
            tag.decompose()
    for tag in list(soup.find_all(True)):
        if getattr(tag, "decomposed", False):
            continue
        if _is_chrome(tag):
            tag.decompose()

    root = soup.find("main") or soup.find("article") or soup.body or soup
    for tag in root.find_all(_BLOCK_TAGS):
        tag.insert_before("\n")
        tag.insert_after("\n")
    return root.get_text(separator="")


def normalise_text(text: str) -> str:
    """Unicode NFKC, unified line endings, collapsed spaces, no empty lines."""
    text = unicodedata.normalize("NFKC", text)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = []
    for line in text.split("\n"):
        line = _WS.sub(" ", line).strip()
        if line:
            lines.append(line)
    return "\n".join(lines)


def normalise_html(html: str) -> str:
    return normalise_text(html_to_text(html))


def looks_like_html(content: str) -> bool:
    head = content[:2000].lower()
    return "<html" in head or "<body" in head or "<!doctype html" in head or bool(re.search(r"<(p|div|h[1-6])[\s>]", head))


def normalise_any(content: str) -> str:
    return normalise_html(content) if looks_like_html(content) else normalise_text(content)


def sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def word_count(text: str) -> int:
    return len(text.split())
