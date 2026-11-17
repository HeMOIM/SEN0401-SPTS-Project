"""Finding the model's copy of a clause in the document (the stored clause is always the document's own wording)."""

from __future__ import annotations

from clausetrail.pipeline.extract import locate

DOC = (
    "How We Work With Other Meta Companies\n"
    "We work with third-party service providers and other Meta Companies to help us operate, provide, improve, "
    "understand, customize, support, and market our Services. For example, we use cookies to provide our Services "
    "for web and desktop and other web-based services. We may also share information. For example, if you use a "
    "data backup service integrated with our Services (like iCloud or Google Account), they will receive information "
    "you share with them, such as your WhatsApp messages.\n"
)


def found(clause: str) -> str | None:
    span = locate(clause, DOC)
    return DOC[span[0] : span[1]] if span else None


def test_exact_copy():
    assert found("We may also share information.") == "We may also share information."


def test_typographic_hyphen_from_the_model():
    clause = "We work with third\u2011party service providers and other Meta Companies to help us operate, provide, improve, understand, customize, support, and market our Services."
    assert found(clause).startswith("We work with third-party service providers")


def test_capitalised_first_word_keeps_the_documents_casing():
    clause = "If you use a data backup service integrated with our Services (like iCloud or Google Account), they will receive information you share with them, such as your WhatsApp messages."
    assert found(clause) == clause[0].lower() + clause[1:]


def test_small_slip_maps_to_the_documents_sentence_only():
    # the model dropped "our"; the stored text is the document's sentence and stops at its full stop
    clause = "For example, we use cookies to provide Services for web and desktop and other web-based services."
    assert found(clause) == "For example, we use cookies to provide our Services for web and desktop and other web-based services."


def test_invented_text_is_not_located():
    assert found("We sell your biometric data to insurance companies every Tuesday.") is None
    assert found("For example, we use cookies to track you across every website you visit for advertising.") is None
