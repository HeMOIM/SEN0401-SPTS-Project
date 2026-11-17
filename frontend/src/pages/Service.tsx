import {
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
  ViewTransition,
  type FormEvent,
} from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, apiUrl, type CategoryChange, type Comparison, type Timeline } from "../lib/api";
import { exampleQuestions, kindKey, KIND_LABELS } from "../lib/concepts";
import {
  documentName,
  formatDate,
  plural,
  published,
  shortUrl,
  statusLabel,
} from "../lib/helpers";
import {
  Breadcrumb,
  ChangeTypeTag,
  ErrorNotice,
  ExternalLink,
  Loading,
  Page,
  Reveal,
  shortHash,
  Skeleton,
  Tags,
  useLoad,
} from "../components/ui";
import { InlineRedline } from "../components/Redline";
import { Seal } from "../components/Seal";

/** The previous published version of the same document, if any. */
function previousOf(version: Timeline, versions: Timeline[]): Timeline | undefined {
  const earlier = versions.filter(
    (v) => v.sourceUrl === version.sourceUrl && v.versionNo < version.versionNo,
  );
  return (
    earlier.find((v) => v.versionNo === version.previousVersionNo) ??
    earlier.sort((a, b) => b.versionNo - a.versionNo)[0]
  );
}

/** Changes within one category, merged per clause pair so a clause shows once with all its concepts. */
function byClause(changes: CategoryChange[]) {
  const groups = new Map<string, { change: CategoryChange; concepts: string[] }>();
  for (const change of changes) {
    const key = `${change.oldClause?.id ?? ""}|${change.newClause?.id ?? ""}`;
    const group = groups.get(key);
    if (group) group.concepts.push(change.conceptLabel);
    else groups.set(key, { change, concepts: [change.conceptLabel] });
  }
  return [...groups.values()];
}

function countTypes(comparison: Comparison) {
  const counts = { added: 0, removed: 0, modified: 0 };
  for (const change of comparison.changes) counts[change.changeType]++;
  return counts;
}

/** Compare state lives in the URL (?from=6&to=7) so a comparison can be shared. */
function useComparePair() {
  const [params, setParams] = useSearchParams();
  const setPair = (from: string, to: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set("from", from);
        if (to) next.set("to", to);
        else next.delete("to");
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  return [params, setPair] as const;
}

function Compare({ slug, versions }: { slug: string; versions: Timeline[] }) {
  const latestPair = useMemo(() => {
    for (const version of [...versions].reverse()) {
      const previous = previousOf(version, versions);
      if (previous) return { from: String(previous.versionNo), to: String(version.versionNo) };
    }
    return { from: "", to: "" };
  }, [versions]);
  const [params, setPair] = useComparePair();
  const fromUrl = params.has("from");
  const from = fromUrl ? (params.get("from") ?? "") : latestPair.from,
    to = fromUrl ? (params.get("to") ?? "") : latestPair.to;
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const fromVersion = versions.find((v) => String(v.versionNo) === from);
  const manyDocuments = new Set(versions.map((v) => v.sourceUrl)).size > 1;
  const available = versions.filter(
    (v) => v.sourceUrl === fromVersion?.sourceUrl && String(v.versionNo) !== from,
  );
  const result = useLoad(
    async () => (from && to ? api.compare(slug, Number(from), Number(to)) : null),
    [slug, from, to],
  );
  const data =
    result.data &&
    String(result.data.from.versionNo) === from &&
    String(result.data.to.versionNo) === to
      ? result.data
      : null;
  useEffect(() => setHidden(new Set()), [from, to]);
  const counts = data ? countTypes(data) : null;
  const toggle = (id: string) =>
    startTransition(() =>
      setHidden((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    );

  if (versions.length < 2)
    return (
      <p className="empty">
        Comparison needs two published versions of the same document. This app has{" "}
        {plural(versions.length, "published version")} so far.
      </p>
    );

  return (
    <>
      <div className="compare-controls">
        <div className="field">
          <label className="field-label" htmlFor="compare-from">
            From
          </label>
          <select
            id="compare-from"
            name="from"
            className="input"
            value={from}
            onChange={(event) => setPair(event.target.value, "")}
          >
            <option value="">Choose a version</option>
            {versions.map((v) => (
              <option key={v.versionNo} value={v.versionNo}>
                Version {v.versionNo}
                {manyDocuments ? `, ${documentName(v.sourceUrl)}` : ""}, {formatDate(v.capturedAt)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="compare-to">
            To
          </label>
          <select
            id="compare-to"
            name="to"
            className="input"
            value={to}
            disabled={!from}
            aria-describedby="compare-hint"
            onChange={(event) => setPair(from, event.target.value)}
          >
            <option value="">{from ? "Choose a later version" : "Choose From first"}</option>
            {available.map((v) => (
              <option key={v.versionNo} value={v.versionNo}>
                Version {v.versionNo}, {formatDate(v.capturedAt)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="field-hint" id="compare-hint">
        Only versions of the same document can be compared.
      </p>
      <ErrorNotice
        message={
          result.error &&
          `This comparison could not load (${result.error}). Choose the versions again to retry.`
        }
      />
      {from && to && !data && !result.error && (
        <Loading label="Comparing versions…">
          <div className="compare-skeleton">
            <Skeleton width="45%" />
            <Skeleton className="skeleton-block" />
            <Skeleton className="skeleton-block" />
          </div>
        </Loading>
      )}
      {data && counts && (
        <Reveal>
          <div className="compare-result">
            <div className="compare-summary">
              <p className="counts" aria-live="polite">
                <span className="count" data-type="added">
                  <strong className="tabular">{counts.added}</strong> added
                </span>
                <span className="count" data-type="removed">
                  <strong className="tabular">{counts.removed}</strong> removed
                </span>
                <span className="count" data-type="modified">
                  <strong className="tabular">{counts.modified}</strong> modified
                </span>
              </p>
              <a
                className="btn btn-secondary"
                download
                href={apiUrl(
                  `/services/${encodeURIComponent(slug)}/compare.ttl?from=${from}&to=${to}`,
                )}
              >
                Export Turtle
              </a>
            </div>
            {data.categories.length === 0 ? (
              <p className="empty">
                No clause changed between version {from} and version {to}.
              </p>
            ) : (
              <>
                <div className="filter" role="group" aria-labelledby="filter-label">
                  <span id="filter-label" className="field-label">
                    Show categories
                  </span>
                  <ul className="filter-list">
                    {data.categories.map((category) => (
                      <li key={category.id}>
                        <button
                          type="button"
                          className="filter-toggle"
                          aria-pressed={!hidden.has(category.id)}
                          data-kind={kindKey(category.kind)}
                          title={KIND_LABELS[kindKey(category.kind)]}
                          onClick={() => toggle(category.id)}
                        >
                          <span className="filter-check" aria-hidden="true" />
                          {category.label}
                          <span className="filter-count tabular">{category.changes.length}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {hidden.size > 0 && (
                    <button
                      type="button"
                      className="btn-text"
                      onClick={() => startTransition(() => setHidden(new Set()))}
                    >
                      Show all categories
                    </button>
                  )}
                </div>
                <div className="change-groups">
                  {data.categories
                    .filter((category) => !hidden.has(category.id))
                    .map((category) => (
                      <ViewTransition
                        key={category.id}
                        enter="item-enter"
                        exit="item-exit"
                        update="item-move"
                        default="none"
                      >
                        <section className="change-group" aria-labelledby={`cat-${category.id}`}>
                          <h3 id={`cat-${category.id}`} className="change-group-title">
                            <span className="tag-marker" data-kind={kindKey(category.kind)} aria-hidden="true" />
                            {category.label}
                            <span className="change-group-kind">{category.kindLabel}</span>
                          </h3>
                          {byClause(category.changes).map(({ change, concepts }) => (
                            <article
                              className="change-item"
                              key={`${change.oldClause?.id}-${change.newClause?.id}`}
                            >
                              <header className="change-item-head">
                                <ChangeTypeTag type={change.changeType} />
                                <span className="change-concepts">{concepts.join(", ")}</span>
                                <span className="clause-ids">
                                  {change.oldClause && (
                                    <code translate="no">{change.oldClause.id}</code>
                                  )}
                                  {change.oldClause && change.newClause && (
                                    <span className="muted"> to </span>
                                  )}
                                  {change.newClause && (
                                    <code translate="no">{change.newClause.id}</code>
                                  )}
                                </span>
                              </header>
                              <InlineRedline
                                before={change.oldClause?.text}
                                after={change.newClause?.text}
                              />
                            </article>
                          ))}
                        </section>
                      </ViewTransition>
                    ))}
                  {hidden.size === data.categories.length && (
                    <p className="empty">All categories are hidden. Choose one above to show its changes.</p>
                  )}
                </div>
              </>
            )}
          </div>
        </Reveal>
      )}
    </>
  );
}

function ServiceSkeleton() {
  return (
    <Loading label="Loading app…">
      <div className="service-head">
        <Skeleton className="skeleton-title" width="min(320px, 70%)" />
        <Skeleton width="40%" />
      </div>
      <div className="inspect">
        <div className="inspect-history">
          {[0, 1, 2, 3].map((i) => (
            <div className="skeleton-row" key={i}>
              <Skeleton width="30%" />
              <Skeleton width="60%" />
            </div>
          ))}
        </div>
        <div className="inspect-ask">
          <Skeleton className="skeleton-block" />
          <Skeleton width="50%" />
        </div>
      </div>
    </Loading>
  );
}

export default function ServicePage() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const result = useLoad(() => api.service(slug), [slug]);
  const service = result.data?.slug === slug ? result.data : undefined;
  const [question, setQuestion] = useState(""),
    [since, setSince] = useState(""),
    [questionError, setQuestionError] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [, setPair] = useComparePair();
  const questionRef = useRef<HTMLTextAreaElement>(null);
  const compareRef = useRef<HTMLHeadingElement>(null);

  if (!service)
    return (
      <Page title={slug}>
        <Breadcrumb items={[{ label: "Apps", to: "/" }, { label: slug }]} />
        {result.error ? (
          <div className="page-head">
            <h1>App not found</h1>
            <ErrorNotice
              message={`This app could not load (${result.error}). Check the address or search for the app again.`}
            />
            <Link className="btn btn-secondary" to="/">
              Search tracked apps
            </Link>
          </div>
        ) : (
          <ServiceSkeleton />
        )}
      </Page>
    );

  const versions = service.timeline.filter((v) => published(v.status));
  const examples = exampleQuestions(service.timeline);

  function ask(event: FormEvent) {
    event.preventDefault();
    if (!question.trim()) {
      setQuestionError("Type a question first, or pick one of the examples.");
      questionRef.current?.focus();
      return;
    }
    const params = new URLSearchParams({ q: question.trim() });
    if (since) params.set("since", since);
    navigate(`/service/${slug}/answer?${params}`);
  }

  function compareWith(from: Timeline, to: Timeline) {
    setPair(String(from.versionNo), String(to.versionNo));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    compareRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    compareRef.current?.focus({ preventScroll: true });
  }

  return (
    <Page title={service.name}>
      <Breadcrumb items={[{ label: "Apps", to: "/" }, { label: service.name }]} />
      <header className="service-head">
        <h1 translate="no">{service.name}</h1>
        <p className="service-meta">
          <span>{service.category}</span>
          <span className="muted">{plural(versions.length, "published version")}</span>
        </p>
        {service.policyUrls.length > 0 && (
          <ul className="doc-links" aria-label="Policy documents">
            {service.policyUrls.map((url) => (
              <li key={url}>
                <ExternalLink href={url}>{documentName(url)}</ExternalLink>
                <span className="muted small"> {shortUrl(url)}</span>
              </li>
            ))}
          </ul>
        )}
      </header>

      <div className="inspect">
        <section className="inspect-ask" aria-labelledby="ask-title">
          <h2 id="ask-title">Ask about {service.name}</h2>
          <form className="ask-form" onSubmit={ask} noValidate>
            <div className="field">
              <label className="field-label" htmlFor="question">
                Your question
              </label>
              <textarea
                ref={questionRef}
                id="question"
                name="question"
                className="input"
                rows={3}
                value={question}
                aria-invalid={questionError ? true : undefined}
                aria-describedby={questionError ? "question-error" : undefined}
                onChange={(event) => {
                  setQuestion(event.target.value);
                  setQuestionError("");
                }}
                placeholder="What changed about my location data…"
                autoComplete="off"
                data-slash-focus
              />
              <ErrorNotice id="question-error" message={questionError} />
            </div>
            <div className="ask-row">
              <div className="field">
                <label className="field-label" htmlFor="since">
                  Only changes since <span className="optional">(optional)</span>
                </label>
                <input
                  id="since"
                  name="since"
                  type="date"
                  className="input"
                  value={since}
                  onChange={(event) => setSince(event.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary">
                Ask ClauseTrail
              </button>
            </div>
          </form>
          {examples.length > 0 && (
            <div className="examples">
              <p className="field-label" id="examples-label">
                Questions about this app’s changes
              </p>
              <ul aria-labelledby="examples-label">
                {examples.map((example) => (
                  <li key={example}>
                    <button
                      type="button"
                      className="example"
                      aria-pressed={question === example}
                      onClick={() => {
                        setQuestion(example);
                        setQuestionError("");
                        questionRef.current?.focus();
                      }}
                    >
                      {example}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="inspect-history" aria-labelledby="history-title">
          <h2 id="history-title">Revision history</h2>
          <p className="muted small">
            {plural(service.timeline.length, "version")}, oldest first. Open a version for its anchor
            record.
          </p>
          {service.timeline.length === 0 ? (
            <p className="empty">No published versions yet. The first capture appears here once it is reviewed.</p>
          ) : (
            <ol className="trail">
              {service.timeline.map((version) => {
                const expanded = open === version.versionNo;
                const anchored = Boolean(version.anchorUrl);
                const previous = previousOf(version, versions);
                const detailsId = `version-${version.versionNo}-details`;
                return (
                  <li
                    key={version.versionNo}
                    className="trail-item"
                    data-open={expanded || undefined}
                    data-anchored={anchored || undefined}
                  >
                    <span className="trail-mark" aria-hidden="true">
                      {anchored ? <Seal kind="anchored" size={22} /> : <span className="trail-tick" />}
                    </span>
                    <button
                      type="button"
                      className="trail-head"
                      aria-expanded={expanded}
                      aria-controls={detailsId}
                      onClick={() => setOpen(expanded ? null : version.versionNo)}
                    >
                      <span className="trail-title">
                        <span className="trail-version">Version {version.versionNo}</span>
                        <time className="trail-date tabular" dateTime={version.capturedAt}>
                          {formatDate(version.capturedAt)}
                        </time>
                      </span>
                      <span className="trail-sub">
                        <span>{documentName(version.sourceUrl)}</span>
                        <span className="trail-status" data-status={version.status}>
                          {statusLabel(version.status)}
                        </span>
                      </span>
                      {version.changedCategories?.length ? (
                        <span className="trail-tags">
                          {version.changedCategories.map((chip) => (
                            <span className="tag" data-kind={kindKey(chip.kind)} key={chip.id} title={KIND_LABELS[kindKey(chip.kind)]}>
                              <span className="tag-marker" aria-hidden="true" />
                              {chip.label}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="trail-first">First capture</span>
                      )}
                      <svg className="trail-chevron" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                        <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" />
                      </svg>
                    </button>
                    <div id={detailsId} className="trail-details" inert={!expanded}>
                      <div className="trail-details-inner">
                        <div className="trail-body">
                        <dl className="facts">
                          <div>
                            <dt>Anchor transaction</dt>
                            <dd>
                              {version.anchorTx && version.anchorUrl ? (
                                <ExternalLink href={version.anchorUrl} className="mono">
                                  {shortHash(version.anchorTx, 10)}
                                </ExternalLink>
                              ) : (
                                "Not anchored yet"
                              )}
                            </dd>
                          </div>
                          <div>
                            <dt>Block time</dt>
                            <dd className="tabular">
                              {version.blockTime ? formatDate(version.blockTime, true) : "Anchor pending"}
                            </dd>
                          </div>
                          <div>
                            <dt>Document hash</dt>
                            <dd>
                              <code translate="no" title={version.docHash}>
                                {shortHash(version.docHash, 12)}
                              </code>
                            </dd>
                          </div>
                          {typeof version.changeCount === "number" && version.changeCount > 0 && (
                            <div>
                              <dt>Changes</dt>
                              <dd>{plural(version.changeCount, "clause change")}</dd>
                            </div>
                          )}
                        </dl>
                        <div className="trail-actions">
                          {anchored && (
                            <Link
                              className="btn btn-secondary"
                              to={`/verify?service=${slug}&version=${version.versionNo}`}
                            >
                              Verify version {version.versionNo}
                            </Link>
                          )}
                          {previous && published(version.status) && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => compareWith(previous, version)}
                            >
                              Compare with previous
                            </button>
                          )}
                        </div>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section className="inspect-compare" aria-labelledby="compare-title">
          <h2 id="compare-title" ref={compareRef} tabIndex={-1}>
            Compare versions
          </h2>
          <Compare key={slug} slug={slug} versions={versions} />
        </section>
      </div>
    </Page>
  );
}
