import { useMemo, useState, type MouseEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api, type Answer, type Change } from "../lib/api";
import { changeIds, evidenceParts } from "../lib/evidence";
import { formatDate, splitCitations } from "../lib/helpers";
import {
  Breadcrumb,
  ChangeTypeTag,
  ErrorNotice,
  ExternalLink,
  Loading,
  Page,
  Reveal,
  Skeleton,
  Tags,
  useLoad,
} from "../components/ui";
import { ClauseText, useSeenOnce } from "../components/Redline";
import { Seal } from "../components/Seal";

type Sentence = Answer["sentences"][number];

function EvidenceCard({
  change,
  index,
  sentences,
  active,
}: {
  change: Change;
  index: number;
  sentences: Sentence[];
  active: boolean;
}) {
  const [ref, seen] = useSeenOnce<HTMLLIElement>();
  const { before, after } = evidenceParts(change, sentences);
  const columns = [
    { label: "Before", clause: change.oldClause, parts: before },
    { label: "After", clause: change.newClause, parts: after },
  ];
  return (
    <li
      ref={ref}
      id={`evidence-${index}`}
      tabIndex={-1}
      className={`sheet evidence${seen ? " is-seen" : ""}`}
      data-active={active || undefined}
      aria-labelledby={`evidence-${index}-title`}
    >
      <header className="evidence-head">
        <h3 id={`evidence-${index}-title`} className="evidence-title">
          <ChangeTypeTag type={change.changeType} />
          <span className="sr-only"> clause </span>
          <code translate="no">{change.citation}</code>
        </h3>
        <Tags items={change.concepts} label="Concepts" />
      </header>
      <div className="evidence-columns" data-single={!change.oldClause || !change.newClause || undefined}>
        {columns.map(({ label, clause, parts }) =>
          clause && parts ? (
            <div className="evidence-column" key={label}>
              <p className="evidence-label">
                {label} <code translate="no">{clause.id}</code>
                <span className="muted"> in version {clause.versionNo}</span>
              </p>
              <ClauseText parts={parts} />
            </div>
          ) : null,
        )}
      </div>
    </li>
  );
}

function AnswerSkeleton() {
  return (
    <Loading label="Finding the clauses that answer your question…">
      <div className="answer-layout">
        <div className="answer-main">
          <div className="sheet answer-sheet">
            <Skeleton width="92%" />
            <Skeleton width="80%" />
            <Skeleton width="55%" />
          </div>
          <div className="sheet evidence">
            <Skeleton width="30%" />
            <Skeleton className="skeleton-block" />
          </div>
        </div>
        <div className="answer-aside">
          <Skeleton className="skeleton-block" />
        </div>
      </div>
    </Loading>
  );
}

export default function AnswerPage() {
  const { slug = "" } = useParams();
  const [params] = useSearchParams();
  const question = params.get("q") || "",
    since = params.get("since") || "";
  const result = useLoad(
    () =>
      question.trim()
        ? api.ask(slug, question, since)
        : Promise.reject(new Error("There is no question in this address")),
    [slug, question, since],
  );
  const [active, setActive] = useState<number | null>(null);
  const answer = result.data && !result.loading ? result.data : undefined;

  const cardFor = useMemo(() => {
    const map = new Map<string, number>();
    answer?.changes.forEach((change, i) => changeIds(change).forEach((id) => map.has(id) || map.set(id, i)));
    return map;
  }, [answer]);

  function jump(event: MouseEvent<HTMLAnchorElement>, index: number) {
    event.preventDefault();
    const card = document.getElementById(`evidence-${index}`);
    if (!card) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    card.focus({ preventScroll: true });
    setActive(index);
  }

  // A render function, not a component: re-rendering on hover must not remount the focused link.
  function citation(id: string, key: string) {
    const index = cardFor.get(id);
    if (index === undefined)
      return (
        <sup key={key} className="cite cite-missing" title="This clause is not in the evidence below">
          {id}
        </sup>
      );
    return (
      <sup key={key}>
        <a
          className="cite"
          href={`#evidence-${index}`}
          aria-describedby={`evidence-${index}-title`}
          onMouseEnter={() => setActive(index)}
          onMouseLeave={() => setActive(null)}
          onFocus={() => setActive(index)}
          onBlur={() => setActive(null)}
          onClick={(event) => jump(event, index)}
          translate="no"
        >
          {id}
        </a>
      </sup>
    );
  }

  function renderSentence(sentence: Sentence) {
    const parts = splitCitations(sentence.text);
    const inline = new Set(parts.flatMap((p) => (p.type === "citation" ? [p.id] : [])));
    return (
      <>
        {parts.map((part, j) =>
          part.type === "text" ? (
            <span key={j}>
              {parts[j + 1]?.type === "citation" ? part.text.replace(/\s+$/, "") : part.text}
            </span>
          ) : (
            citation(part.id, String(j))
          ),
        )}
        {sentence.citations
          .filter((id) => !inline.has(id))
          .map((id) => citation(id, `extra-${id}`))}
      </>
    );
  }

  const serviceName = answer?.serviceName || slug;
  return (
    <Page title={question || "Answer"}>
      <Breadcrumb
        items={[
          { label: "Apps", to: "/" },
          { label: serviceName, to: `/service/${slug}` },
          { label: "Answer" },
        ]}
      />
      <header className="question-head">
        <h1 className="question">{question || "No question asked"}</h1>
        <p className="muted">
          Asked about <span translate="no">{serviceName}</span>
          {since ? `, changes since ${formatDate(since)}` : ", all published versions"}
        </p>
      </header>

      {!question.trim() ? (
        <div className="empty">
          <p>Type a question on the app page to see what its policy changes say.</p>
          <Link className="btn btn-secondary" to={`/service/${slug}`}>
            Ask a question
          </Link>
        </div>
      ) : result.error ? (
        <ErrorNotice
          message={`The answer could not load (${result.error}). Go back to the app page and ask again.`}
        />
      ) : !answer ? (
        <AnswerSkeleton />
      ) : (
        <Reveal>
          <div className="answer-layout">
            <div className="answer-main">
              {answer.supported ? (
                <section className="sheet answer-sheet" aria-labelledby="answer-title">
                  <h2 id="answer-title" className="sr-only">
                    What the clauses say
                  </h2>
                  <div className="answer-text">
                    {(answer.sentences.length
                      ? answer.sentences
                      : [{ text: answer.answer, citations: [] }]
                    ).map((sentence, i) => (
                      <p key={i}>{renderSentence(sentence)}</p>
                    ))}
                  </div>
                  <p className="answer-note muted small">
                    Each id links to the clause it quotes in the evidence below.
                  </p>
                </section>
              ) : (
                <section className="sheet answer-sheet answer-none" aria-labelledby="answer-title">
                  <h2 id="answer-title">No supported change found</h2>
                  <p>
                    No stored clause change in <span translate="no">{serviceName}</span>’s published
                    versions answers this question, so ClauseTrail does not guess.
                  </p>
                  {answer.matchedConcepts.length > 0 && (
                    <div className="matched">
                      <p className="field-label">Concepts it looked for</p>
                      <Tags items={answer.matchedConcepts} label="Concepts it looked for" />
                    </div>
                  )}
                  <Link className="btn btn-secondary" to={`/service/${slug}`}>
                    Ask a different question
                  </Link>
                </section>
              )}

              {answer.changes.length > 0 && (
                <section aria-labelledby="evidence-heading" className="evidence-section">
                  <h2 id="evidence-heading">Evidence</h2>
                  <ol className="evidence-list">
                    {answer.changes.map((change, i) => (
                      <EvidenceCard
                        key={`${change.citation}-${i}`}
                        change={change}
                        index={i}
                        sentences={answer.sentences}
                        active={active === i}
                      />
                    ))}
                  </ol>
                </section>
              )}
            </div>

            <aside className="answer-aside" aria-labelledby="records-title">
              <h2 id="records-title">Version records</h2>
              {answer.versions.length === 0 ? (
                <p className="muted">No published versions were used for this answer.</p>
              ) : (
                <ul className="records">
                  {answer.versions.map((version) => (
                    <li className="record" key={version.versionNo}>
                      <Seal kind={version.anchorUrl ? "anchored" : "pending"} size={40} />
                      <div className="record-body">
                        <p className="record-title">Version {version.versionNo}</p>
                        {version.anchorUrl ? (
                          <>
                            <p className="record-state">Verified on Ethereum</p>
                            <p className="muted small">
                              Block time{" "}
                              <span className="tabular nowrap">{formatDate(version.blockTime, true)}</span>
                            </p>
                            <p className="record-links small">
                              <ExternalLink href={version.anchorUrl}>Transaction</ExternalLink>
                              <Link to={`/verify?service=${slug}&version=${version.versionNo}`}>
                                Verify it yourself
                              </Link>
                            </p>
                          </>
                        ) : (
                          <p className="record-state record-pending">Anchor pending</p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </div>
        </Reveal>
      )}

      <aside className="disclaimer" role="note" aria-label="Disclaimer">
        <p>
          <strong>Not legal advice.</strong>{" "}
          {answer?.disclaimer ||
            "ClauseTrail reports what a service’s published terms say and how they changed. It is not legal advice and does not say whether any practice is lawful."}
        </p>
      </aside>
    </Page>
  );
}
