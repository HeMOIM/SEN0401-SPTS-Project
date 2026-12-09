import { useEffect, useMemo, useRef, useState, ViewTransition, type MouseEvent, type ReactNode } from "react";
import { useLocation, useParams, useSearchParams } from "react-router-dom";
import { api, type Answer, type Change, type Service, type Version } from "../lib/api";
import { memoApi } from "../lib/memo";
import { QUESTION_NAME, stagger } from "../lib/motion";
import { errorMessage, formatDate, plural, published, splitCitations, versionDate } from "../lib/helpers";
import { alignRow, countWords, docLength, readPlan, sideCounts, sideInfo, splitDocuments } from "../lib/trail";
import { conceptWords, madeBy, numberQuotes, singlePublished, singlePublishedWords } from "../lib/answer";
import { changeQuestionHref } from "../lib/ask";
import { Strip, TrailKey } from "../components/trail/Trail";
import { isLoaded, proofOf, useTrailCache } from "../components/trail/data";
import { MotionLink, scrollToAndSweep } from "../components/ui/motion";
import { ClauseDiff, ErrorMark, ProofMark } from "../components/ui/Marks";
import { SITE_TITLE } from "../components/ui/load";
import { TextBar } from "../components/ui/Overlay";

type Sentence = Answer["sentences"][number];

const CHANGE_WORD = { added: "Added", removed: "Removed", modified: "Changed" } as const;
const DISCLAIMER =
  "ClauseTrail reports what a service’s published terms say and how they changed. It is not legal advice and does not say whether any practice is lawful.";

/** The answer: handed over by the Service page, or asked again when the page is opened directly. */
function useAnswer(slug: string, question: string, since: string) {
  const handed = useLocation().state as { answer?: Answer; q?: string; since?: string } | null;
  const [state, setState] = useState<{ key: string; answer?: Answer; error?: string }>({ key: "" });
  const key = `${slug}\n${question}\n${since}`;
  useEffect(() => {
    let live = true;
    if (handed?.answer && handed.q === question.trim() && (handed.since ?? "") === since) {
      setState({ key, answer: handed.answer });
      return;
    }
    if (!question.trim()) {
      setState({ key, error: "" });
      return;
    }
    setState({ key });
    api
      .ask(slug, question, since || undefined)
      .then((answer) => live && setState({ key, answer }))
      .catch((error: unknown) => live && setState({ key, error: errorMessage(error) }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the hand-over is read once per question
  }, [key]);
  return state.key === key ? state : { key };
}

/** The app (name, documents, timeline) and every captured version, for the context link and the map. */
function useServiceInfo(slug: string) {
  const [info, setInfo] = useState<{ slug: string; service?: Service; versions?: Version[] }>({ slug });
  useEffect(() => {
    let live = true;
    Promise.all([memoApi.service(slug).catch(() => undefined), memoApi.versions(slug).catch(() => undefined)]).then(
      ([service, versions]) => live && setInfo({ slug, service, versions }),
    );
    return () => {
      live = false;
    };
  }, [slug]);
  return info.slug === slug ? info : { slug };
}

export default function AnswerPage() {
  const { slug = "" } = useParams();
  const [params] = useSearchParams();
  const question = params.get("q") || "";
  const since = params.get("since") || "";
  const result = useAnswer(slug, question, since);
  const info = useServiceInfo(slug);
  const answer = result.answer;
  const serviceName = answer?.serviceName || info.service?.name || slug;

  useEffect(() => {
    document.title = `${question || "Answer"} | ${SITE_TITLE}`;
  }, [question]);

  const documents = useMemo(
    () => (info.service ? splitDocuments(info.service.policyUrls, info.service.timeline) : []),
    [info.service],
  );
  const readUrls = [...new Set((answer?.versions ?? []).map((v) => v.sourceUrl))];
  // "No change to report yet" (one published version per document): no subtitle promising changes.
  const single =
    answer && !answer.supported && !answer.versions.length && info.service
      ? singlePublished(info.service.policyUrls, info.service.timeline)
      : null;
  if (!readUrls.length && single?.length === 1) readUrls.push(single[0].version.sourceUrl);
  const contextDoc = readUrls.length === 1 ? documents.find((d) => d.sourceUrl === readUrls[0]) : undefined;
  const back = `/service/${encodeURIComponent(slug)}`;
  // Back on the app page with the question and Since filled in, the caret in the question.
  const change = question.trim() ? changeQuestionHref(slug, question.trim(), since || null, contextDoc?.key) : null;
  // Any time reads the whole published history; a date written in the question can start it later.
  const read = answer?.versions ?? [];
  const readNos = new Set(read.map((v) => v.versionNo));
  const firstRead = [...read].sort((a, b) => (a.capturedAt < b.capturedAt ? -1 : 1))[0];
  const partial =
    firstRead &&
    (info.service?.timeline ?? []).some(
      (v) => published(v.status) && readUrls.includes(v.sourceUrl) && !readNos.has(v.versionNo),
    );
  const scope = since
    ? `Changes since ${formatDate(since)}`
    : partial
      ? `Changes since ${versionDate(firstRead.capturedAt, firstRead.versionNo)}`
      : "Changes across the whole published history";

  return (
    <div className="frame ans">
      <p className="ans-context">
        <MotionLink direction="back" to={contextDoc ? `${back}?doc=${contextDoc.key}` : back}>
          <span translate="no">{serviceName}</span>
          {contextDoc ? ` · ${contextDoc.name}` : ""}
        </MotionLink>
        {change && (
          <MotionLink direction="back" className="ans-change" to={change} state={{ edit: true }}>
            Change the question
          </MotionLink>
        )}
      </p>
      {/* The question asked on the app page becomes this heading (and goes back on Change). */}
      <ViewTransition name={QUESTION_NAME} share="vt-text" default="none">
        <h1 className="ans-question">{question || "No question asked"}</h1>
      </ViewTransition>
      {!single && (
        <p className="ans-scope">{scope}</p>
      )}

      {!question.trim() ? (
        <p className="ans-line">
          Type a question on the app page to see what its policy changes say.{" "}
          <MotionLink direction="back" to={back}>
            Back to {serviceName}
          </MotionLink>
        </p>
      ) : result.error !== undefined ? (
        <p className="ui-error ans-line" role="alert">
          <ErrorMark />
          <span>
            The answer could not load ({result.error}).{" "}
            <MotionLink direction="back" to={back}>
              Back to {serviceName}
            </MotionLink>
          </span>
        </p>
      ) : !answer ? (
        <AnswerSkeleton />
      ) : (
        <AnswerBody
          slug={slug}
          answer={answer}
          service={info.service}
          versions={info.versions}
          since={since}
          changeHref={change}
        />
      )}

      <p className="ans-disclaimer" role="note">
        <strong>Not legal advice.</strong> {answer?.disclaimer || DISCLAIMER}
      </p>
    </div>
  );
}

function AnswerSkeleton() {
  return (
    <div className="ans-grid" aria-busy="true">
      <p className="sr-only" role="status">
        Finding the clauses that answer your question…
      </p>
      <div className="ans-main" aria-hidden="true">
        <TextBar width="92%" />
        <TextBar width="80%" />
        <TextBar width="48%" />
        <TextBar className="ui-textbar--block" width="100%" />
      </div>
      <div className="ans-map ans-map--skeleton" aria-hidden="true">
        <TextBar width="40%" />
        <TextBar className="ui-textbar--block" width="100%" />
      </div>
    </div>
  );
}

function AnswerBody({
  slug,
  answer,
  service,
  versions,
  since,
  changeHref,
}: {
  slug: string;
  answer: Answer;
  service?: Service;
  versions?: Version[];
  since: string;
  /** "Change the question": the app page with this question and Since restored. */
  changeHref: string | null;
}) {
  const { quotes, numberOf, marks } = useMemo(() => numberQuotes(answer), [answer]);
  const [lit, setLit] = useState<number | null>(null);
  const hasMap = answer.versions.length > 0;
  // One published version per document: no versions were read, but there is a picture to point at.
  const singleDocs = !hasMap && !answer.supported && service ? singlePublished(service.policyUrls, service.timeline) : null;
  const mapVersions = hasMap
    ? answer.versions
    : (singleDocs ?? []).flatMap((doc) => service?.timeline.filter((v) => v.versionNo === doc.version.versionNo) ?? []);
  // A quote whose whole clause the answer already quotes is not printed twice.
  const answered = answer.sentences.map((sentence) => sentence.text).join(" ").replace(/\s+/g, " ");
  const quotedInFull = (change: Change) =>
    change.changeType === "added" &&
    Boolean(change.newClause?.text) &&
    answered.includes((change.newClause?.text ?? "").replace(/\s+/g, " ").trim());
  const serviceName = answer.serviceName || service?.name || slug;
  const back = `/service/${encodeURIComponent(slug)}`;
  const versionOf = (no: number | undefined) =>
    answer.versions.find((v) => v.versionNo === no) ?? service?.timeline.find((v) => v.versionNo === no);

  function jump(event: MouseEvent<HTMLAnchorElement>, n: number) {
    event.preventDefault();
    const quote = document.getElementById(`quote-${n}`);
    if (!quote) return;
    quote.focus({ preventScroll: true });
    scrollToAndSweep(quote);
    setLit(n);
  }

  // A render function, not a component: re-rendering on hover must not remount the focused link.
  function citation(id: string, key: string) {
    const n = numberOf.get(id);
    if (n === undefined)
      return (
        <code key={key} className="ans-cite ans-cite--missing" translate="no">
          {id}
        </code>
      );
    return (
      <a
        key={key}
        className="ans-cite"
        data-lit={lit === n || undefined}
        href={`#quote-${n}`}
        aria-describedby={`quote-${n}-meta`}
        onMouseEnter={() => setLit(n)}
        onMouseLeave={() => setLit(null)}
        onFocus={() => setLit(n)}
        onBlur={() => setLit(null)}
        onClick={(event) => jump(event, n)}
        translate="no"
      >
        {n} · {id}
      </a>
    );
  }

  function renderSentence(sentence: Sentence) {
    const parts = splitCitations(sentence.text);
    const inline = new Set(parts.flatMap((p) => (p.type === "citation" ? [p.id] : [])));
    return (
      <>
        {parts.map((part, j) =>
          part.type === "text" ? <span key={j}>{part.text}</span> : citation(part.id, String(j)),
        )}
        {sentence.citations
          .filter((id) => !inline.has(id))
          .map((id) => (
            <span key={`extra-${id}`}> {citation(id, id)}</span>
          ))}
      </>
    );
  }

  // Versions read, oldest and newest, for the "no supported change" sentence and its next step.
  const read = [...answer.versions].sort((a, b) => (a.capturedAt < b.capturedAt ? -1 : 1));
  const span = (v: Version) => versionDate(v.capturedAt, v.versionNo);
  const readUrls = new Set(read.map((v) => v.sourceUrl));
  const about = conceptWords(answer.matchedConcepts);
  let noneTitle: ReactNode = "No change found for this question";
  let noneWhat: ReactNode = null;
  let noneNext: ReactNode = null;
  if (!answer.supported) {
    const between =
      read.length >= 2 && readUrls.size === 1
        ? `between ${span(read[0])} and ${span(read[read.length - 1])}`
        : `in the ${plural(read.length, "published version")} read`;
    if (hasMap) {
      noneWhat = about
        ? `No clause about ${about} changed ${between}.`
        : `No clause change ${between} matches this question.`;
      const docs = service ? splitDocuments(service.policyUrls, service.timeline) : [];
      const doc = readUrls.size === 1 ? docs.find((d) => d.sourceUrl === read[0].sourceUrl) : undefined;
      const compare =
        doc && read.length >= 2
          ? `${back}?doc=${doc.key}&from=${read[0].versionNo}&to=${read[read.length - 1].versionNo}`
          : back;
      const comparison = (
        <MotionLink direction="back" to={compare}>
          the full comparison on the {serviceName} page
        </MotionLink>
      );
      noneNext =
        since && changeHref ? (
          <>
            <MotionLink direction="back" to={changeHref} state={{ edit: true }}>
              Change the question
            </MotionLink>{" "}
            to try an earlier “since” date, or see {comparison}.
          </>
        ) : (
          <>See {comparison}.</>
        );
    } else {
      const anyPublished = (service?.timeline ?? []).some((v) => published(v.status));
      const newest = [...(versions ?? [])].sort((a, b) => (a.capturedAt < b.capturedAt ? 1 : -1))[0];
      const single = service ? singlePublished(service.policyUrls, service.timeline) : null;
      if (single) {
        noneTitle = null;
        noneWhat = (
          <>
            <strong>No change to report yet:</strong> {singlePublishedWords(serviceName, single)}. ClauseTrail
            answers questions about changes between published versions.
          </>
        );
        noneNext = (
          <MotionLink direction="back" to={back}>
            Back to {serviceName}
          </MotionLink>
        );
      } else if (service && !anyPublished) {
        noneWhat = `${serviceName} has no published version yet, so there is no clause to quote.`;
        noneNext = (
          <>
            {newest
              ? `The version captured on ${formatDate(newest.capturedAt)} is ${
                  newest.status === "in_review" ? "in review" : "not published yet"
                }. `
              : ""}
            <MotionLink direction="back" to={back}>
              Back to {serviceName}
            </MotionLink>
          </>
        );
      } else if (since) {
        noneWhat = `No published version of ${serviceName}’s policies is newer than ${formatDate(since)}, so there is no change to quote.`;
        noneNext = changeHref ? (
          <>
            <MotionLink direction="back" to={changeHref} state={{ edit: true }}>
              Change the question
            </MotionLink>{" "}
            to try an earlier “since” date.
          </>
        ) : (
          <MotionLink direction="back" to={back}>
            Back to {serviceName}
          </MotionLink>
        );
      } else {
        noneWhat = `No published version of ${serviceName}’s policies could be read for this question.`;
        noneNext = (
          <MotionLink direction="back" to={back}>
            Back to {serviceName}
          </MotionLink>
        );
      }
    }
  }

  return (
    <div className="ans-grid" data-map={mapVersions.length > 0 || undefined}>
      <div className="ans-main">
        <section aria-labelledby="ans-answer-title" aria-live="polite">
          <h2 className="sr-only" id="ans-answer-title">
            Answer
          </h2>
          {answer.supported ? (
            <div className="ans-sentences">
              {(answer.sentences.length ? answer.sentences : [{ text: answer.answer, citations: [] }]).map(
                (sentence, i) => (
                  <p key={i} style={{ animationDelay: `${stagger(i)}ms` }}>
                    {renderSentence(sentence)}
                  </p>
                ),
              )}
            </div>
          ) : (
            <div className="ans-none">
              {noneTitle && <p className="ans-none-title">{noneTitle}</p>}
              <p>{noneWhat}</p>
              <p className="ans-none-next">{noneNext}</p>
            </div>
          )}
        </section>

        {quotes.length > 0 && (
          <section className="ans-quotes-section" aria-labelledby="ans-quotes-title">
            <h2 className="ans-h2" id="ans-quotes-title">
              Quoted clauses
            </h2>
            <ol className="ans-quotes">
              {quotes.map(({ number, change }, j) => (
                <QuoteItem
                  key={number}
                  delay={stagger(answer.sentences.length + j)}
                  slug={slug}
                  number={number}
                  change={change}
                  version={versionOf(madeBy(change, answer.versions))}
                  lit={lit === number}
                  onLight={setLit}
                  inAnswer={quotedInFull(change)}
                />
              ))}
            </ol>
          </section>
        )}
      </div>

      {mapVersions.length > 0 && (
        <EvidenceMap
          slug={slug}
          versions={mapVersions}
          title={hasMap ? "Versions read" : mapVersions.length === 1 ? "The published version" : "The published versions"}
          service={service}
          marks={marks}
          lit={lit}
          onLight={setLit}
          numbered={quotes.length > 0}
        />
      )}
    </div>
  );
}

function QuoteItem({
  slug,
  number,
  change,
  version,
  lit,
  onLight,
  inAnswer,
  delay,
}: {
  slug: string;
  number: number;
  change: Change;
  version?: Version;
  lit: boolean;
  onLight: (n: number | null) => void;
  /** The answer above already quotes this whole (added) clause: say so instead of repeating it. */
  inAnswer?: boolean;
  /** Its place in the reading order (ms): quotes arrive after the sentences. */
  delay: number;
}) {
  const clause = change.newClause ?? change.oldClause;
  const proof = version ? proofOf(version) : "none";
  return (
    <li
      className="ans-quote sweepable"
      id={`quote-${number}`}
      style={{ animationDelay: `${delay}ms` }}
      tabIndex={-1}
      data-lit={lit || undefined}
      aria-labelledby={`quote-${number}-meta`}
      onMouseEnter={() => onLight(number)}
      onMouseLeave={() => onLight(null)}
    >
      <p className="ans-quote-meta" id={`quote-${number}-meta`}>
        <span className="ans-quote-n">
          <span className="sr-only">Quote </span>
          {number}
        </span>
        <span aria-hidden="true">·</span>
        <code translate="no">{clause?.id}</code>
        <span aria-hidden="true">·</span>
        <span className="ans-quote-word">{CHANGE_WORD[change.changeType]}</span>
        {version && (
          <>
            <span aria-hidden="true">·</span>
            <span className="ans-quote-date">{versionDate(version.capturedAt, version.versionNo)}</span>
            <span aria-hidden="true">·</span>
            <ProofMark state={proof} />
            {proof === "anchored" && (
              <>
                <span aria-hidden="true">·</span>
                <MotionLink
                  direction="forward"
                  to={`/verify?service=${encodeURIComponent(slug)}&version=${version.versionNo}`}
                >
                  Verify<span className="sr-only"> version {version.versionNo}</span>
                </MotionLink>
              </>
            )}
          </>
        )}
      </p>
      {inAnswer ? (
        <p className="ans-quote-same">The answer above quotes this clause in full.</p>
      ) : (
        <p className="ans-quote-text">
          <ClauseDiff before={change.oldClause?.text} after={change.newClause?.text} />
        </p>
      )}
      {change.concepts.length > 0 && (
        <p className="ans-quote-concepts">{[...new Set(change.concepts.map((c) => c.label))].join(", ")}</p>
      )}
    </li>
  );
}

/**
 * The versions read, drawn like trail rows (one character scale per document). The oldest version
 * read of each document is the baseline (no accents); each later row accents its changes against
 * the row below it (lib/trail readPlan). Quoted ticks carry their number and an ink cap and rise in
 * citation order once the map is on screen.
 */
function EvidenceMap({
  slug,
  versions,
  title,
  service,
  marks,
  lit,
  onLight,
  numbered,
}: {
  slug: string;
  versions: Version[];
  title: string;
  service?: Service;
  marks: ReadonlyMap<string, number[]>;
  lit: number | null;
  onLight: (n: number | null) => void;
  numbered: boolean;
}) {
  const cache = useTrailCache(slug);
  const { details, comparisons, needDetail, needComparison } = cache;
  // Rows already fetched when the map first renders arrive whole; the others draw in.
  const presentAtMount = useRef<Set<number> | null>(null);
  if (presentAtMount.current === null) presentAtMount.current = new Set(details.keys());

  const docs = service ? splitDocuments(service.policyUrls, versions) : [];
  const groups = docs.length
    ? docs.filter((d) => d.versions.length)
    : [{ key: "all", name: "", sourceUrl: "", versions: [...versions].reverse() }];
  const plans = groups.map((group) => readPlan(group.versions));
  const planKey = plans.map((plan) => [...plan.entries()].map(([no, src]) => `${no}:${src?.from ?? ""}`).join()).join("|");

  // Until the app's documents are known, the "all" group mixes documents, and pairing across two
  // documents is a 400 from /compare; versions are fetched right away, comparisons once split.
  const paired = !service || docs.length > 0 || service.policyUrls.length <= 1;
  useEffect(() => {
    for (const plan of plans)
      for (const [no, source] of plan) {
        if (!details.has(no)) needDetail(no);
        if (service && paired && source && !comparisons.has(`${source.from}-${source.to}`))
          needComparison(source.from, source.to);
      }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- planKey covers the plans
  }, [planKey, details, comparisons, needDetail, needComparison, service, paired]);

  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setSeen(true);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const single = versions.length === groups.length && groups.every((group) => group.versions.length === 1);

  return (
    <aside className="ans-map" ref={ref} data-seen={seen || undefined} aria-labelledby="ans-map-title">
      <h2 className="ans-h2" id="ans-map-title">
        {title}
      </h2>
      <TrailKey map numbered={numbered} changed={single ? null : undefined} />
      {groups.map((group, g) => {
        const plan = plans[g];
        const longest = Math.max(
          0,
          ...group.versions.map((v) => {
            const detail = details.get(v.versionNo);
            return isLoaded(detail) ? docLength(detail.clauses.map((c) => ({ length: c.text.length }))) : 0;
          }),
        );
        return (
          <section className="ans-map-doc" key={group.key} aria-label={group.name || undefined}>
            {groups.length > 1 && <h3 className="ans-map-docname">{group.name}</h3>}
            <ol className="ans-map-rows">
              {group.versions.map((version) => {
                const detail = details.get(version.versionNo);
                const source = plan.get(version.versionNo) ?? null;
                const comparison = source ? comparisons.get(`${source.from}-${source.to}`) : undefined;
                const clauses = isLoaded(detail)
                  ? alignRow(detail.clauses, isLoaded(comparison) ? sideInfo(comparison.changes, "new", `since v${source?.from}`) : new Map())
                  : undefined;
                const proof = proofOf(version);
                const changed = isLoaded(comparison) ? countWords(sideCounts(comparison.changes, "new")) : "";
                const counts = isLoaded(detail)
                  ? [
                      plural(detail.clauses.length, "clause"),
                      !source
                        ? single
                          ? "nothing to compare it with yet"
                          : "the oldest version read"
                        : isLoaded(comparison)
                          ? changed
                            ? `${changed} since v${source.from}`
                            : `no clause changed since v${source.from}`
                          : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "";
                const quotedHere = clauses
                  ? [...new Set(clauses.flatMap((c) => marks.get(c.id) ?? []))].sort((a, b) => a - b)
                  : [];
                return (
                  <li className="ans-map-row" key={version.versionNo}>
                    <p className="ans-map-head">
                      <span className="ans-map-date">{formatDate(version.capturedAt)}</span>
                      <span className="ans-map-vno">v{version.versionNo}</span>
                      <ProofMark state={proof} />
                      {proof === "anchored" && (
                        <MotionLink
                          direction="forward"
                          className="ans-map-verify"
                          to={`/verify?service=${encodeURIComponent(slug)}&version=${version.versionNo}`}
                        >
                          Verify<span className="sr-only"> version {version.versionNo}</span>
                        </MotionLink>
                      )}
                    </p>
                    <div className="ans-map-strip">
                      {clauses ? (
                        <Strip
                          clauses={clauses}
                          longestChars={longest}
                          numbers={marks.size ? marks : undefined}
                          lit={lit}
                          onLight={marks.size ? onLight : undefined}
                          enter={!presentAtMount.current?.has(version.versionNo)}
                        />
                      ) : (
                        <div className="tr-loading" aria-hidden="true">
                          <span>{detail instanceof Error ? "Clauses could not load" : "Reading clauses…"}</span>
                        </div>
                      )}
                    </div>
                    <p className="ans-map-under">
                      {counts}
                      {quotedHere.length > 0 && (
                        <>
                          {counts ? " · " : ""}
                          {quotedHere.length === 1 ? "quote " : "quotes "}
                          {quotedHere.join(", ")}
                        </>
                      )}
                    </p>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </aside>
  );
}
