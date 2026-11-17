import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, apiUrl, type Comparison, type Service, type Timeline, type Version } from "../lib/api";
import { errorMessage, formatDate, plural, published, shortUrl } from "../lib/helpers";
import {
  alignRow,
  changeCounts,
  changeInfo,
  countWords,
  defaultDocument,
  docLength,
  sinceRange,
  splitDocuments,
  topConcepts,
  versionsRead,
  type TrailDocument,
} from "../lib/trail";
import { changeRows, groupByCategory, type ChangeRow } from "../lib/changes";
import { initialPick, pickedPair, pickRole, togglePick, type PickState } from "../lib/pick";
import { Trail, TrailKey, TrailSkeleton, type RowView } from "../components/trail/Trail";
import {
  isLoaded,
  prefersReducedMotion,
  proofOf,
  useMedia,
  useTrailCache,
  type TrailCache,
} from "../components/trail/data";
import { Tab, TabList, TabPanel, Tabs } from "../components/ui/Tabs";
import { Button, ButtonLink } from "../components/ui/Button";
import { TextField } from "../components/ui/TextField";
import { Select } from "../components/ui/Select";
import { DatePicker } from "../components/ui/DatePicker";
import { SegmentedChoice } from "../components/ui/Choice";
import { ProgressLine, TextBar } from "../components/ui/Overlay";
import { ClauseDiff, ErrorMark, type ProofState } from "../components/ui/Marks";
import { ExternalArrow } from "../components/ui/icons";

type Row = Timeline | (Version & { previousVersionNo?: null; changedCategories?: undefined });

const UNPUBLISHED_WORDS: Record<string, string> = {
  captured: "Captured: waiting for processing",
  extracted: "Processing: not published yet",
  validated: "Processing: not published yet",
  invalid: "Failed a clause check: not published",
  in_review: "In review: not published yet",
  approved: "Approved: not published yet",
  rejected: "Rejected in review: not published",
};

const PROOF_SPOKEN: Record<ProofState, string> = {
  anchored: "anchored on Ethereum",
  pending: "anchor pending",
  none: "not anchored",
  mismatch: "mismatch",
};

const day = (iso: string) => iso.slice(0, 10);

/* ------------------------------------------------------------------ data */

interface PageData {
  service: Service;
  rows: Row[];
}

/** Timeline (published versions with their change data) plus every captured version for the dashed rows. */
function usePageData(slug: string) {
  const [state, setState] = useState<{ slug: string; data?: PageData; error?: string }>({ slug });
  useEffect(() => {
    let live = true;
    setState({ slug });
    Promise.all([api.service(slug), api.versions(slug).catch(() => null)])
      .then(([service, all]) => {
        if (!live) return;
        const byNo = new Map<number, Row>(service.timeline.map((t) => [t.versionNo, t]));
        for (const version of all ?? [])
          if (!byNo.has(version.versionNo)) byNo.set(version.versionNo, version);
        setState({ slug, data: { service, rows: [...byNo.values()] } });
      })
      .catch((error: unknown) => live && setState({ slug, error: errorMessage(error) }));
    return () => {
      live = false;
    };
  }, [slug]);
  return state.slug === slug ? state : { slug };
}

/* ------------------------------------------------------------------ page */

export default function ServicePage() {
  const { slug = "" } = useParams();
  const page = usePageData(slug);
  const [params, setParams] = useSearchParams();
  const [question, setQuestion] = useState("");
  const cache = useTrailCache(slug);

  const service = page.data?.service;
  useEffect(() => {
    document.title = service ? `${service.name} | ClauseTrail` : "ClauseTrail";
  }, [service]);

  const documents = useMemo(
    () => (page.data ? splitDocuments(page.data.service.policyUrls, page.data.rows) : []),
    [page.data],
  );

  if (page.error)
    return (
      <div className="frame svc">
        <h1 className="svc-title">No app at this address</h1>
        <p className="svc-empty-line">
          ClauseTrail could not load “{slug}”: {page.error}. Check the address, or find the app from the
          search.
        </p>
        <ButtonLink to="/" variant="secondary">
          Find an app
        </ButtonLink>
      </div>
    );

  if (!page.data || !service)
    return (
      <div className="frame svc" aria-busy="true">
        <p className="sr-only" role="status">
          Loading the app…
        </p>
        <div className="svc-head" aria-hidden="true">
          <TextBar className="ui-textbar--title" width="180px" />
          <TextBar width="260px" />
        </div>
        <div className="svc-keyline" aria-hidden="true">
          <TextBar width="min(560px, 80%)" />
        </div>
        <TrailSkeleton />
      </div>
    );

  const keyFromVersion = (no: string | null) =>
    no ? documents.find((d) => d.versions.some((v) => String(v.versionNo) === no))?.key : undefined;
  const current =
    documents.find((d) => d.key === params.get("doc")) ??
    documents.find((d) => d.key === keyFromVersion(params.get("to") || params.get("from"))) ??
    defaultDocument(documents);

  const selectDoc = (key: string) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        next.set("doc", key);
        next.delete("from");
        next.delete("to");
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  return (
    <div className="frame svc">
      <Tabs selectedKey={current?.key} onSelectionChange={(key) => selectDoc(String(key))}>
        <header className="svc-head">
          <h1 className="svc-title" translate="no">
            {service.name}
          </h1>
          {documents.length > 0 && (
            <TabList aria-label={`${service.name} documents`} className="svc-tabs">
              {documents.map((doc) => (
                <Tab key={doc.key} id={doc.key}>
                  {doc.name}
                </Tab>
              ))}
            </TabList>
          )}
          {current && (
            <a className="svc-source" href={current.sourceUrl} target="_blank" rel="noreferrer">
              <span translate="no">{shortUrl(current.sourceUrl)}</span>
              <ExternalArrow />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </header>
        {documents.map((doc) => (
          <TabPanel id={doc.key} key={doc.key}>
            <DocumentView
              key={doc.key}
              slug={slug}
              service={service}
              doc={doc}
              allRows={page.data!.rows}
              cache={cache}
              question={question}
              setQuestion={setQuestion}
            />
          </TabPanel>
        ))}
      </Tabs>
      {documents.length === 0 && <p className="svc-empty-line">This app has no policy links yet.</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ one document */

function DocumentView({
  slug,
  service,
  doc,
  allRows,
  cache,
  question,
  setQuestion,
}: {
  slug: string;
  service: Service;
  doc: TrailDocument<Row>;
  allRows: Row[];
  cache: TrailCache;
  question: string;
  setQuestion: (value: string) => void;
}) {
  const [params, setParams] = useSearchParams();
  const phone = useMedia("(max-width: 720px)");
  const rows = doc.versions;
  const publishedRows = useMemo(() => rows.filter((r) => published(r.status)), [rows]);
  // Compare needs two published versions of this document; until then no row can be picked.
  const comparable = publishedRows.length >= 2;
  const pickables = useMemo(
    () =>
      rows.map((r) => ({
        versionNo: r.versionNo,
        capturedAt: r.capturedAt,
        pickable: comparable && published(r.status),
      })),
    [rows, comparable],
  );
  const [pick, setPick] = useState<PickState>(() => {
    const read = (name: string) => (params.has(name) ? Number(params.get(name)) || null : undefined);
    return initialPick(pickables, read("from"), read("to"));
  });
  const pair = pickedPair(pick, pickables);
  const fromRow = rows.find((r) => r.versionNo === pair.from?.versionNo);
  const toRow = rows.find((r) => r.versionNo === pair.to?.versionNo);

  // Since: "Any time", one option per published version except the newest, or "A date…".
  const [sinceChoice, setSinceChoice] = useState("any");
  const [sinceDate, setSinceDate] = useState("");
  const sinceOptions = useMemo(
    () => [
      { id: "any", label: "Any time" },
      ...publishedRows.slice(1).map((r) => ({
        id: `v${r.versionNo}`,
        label: `${formatDate(r.capturedAt)} (v${r.versionNo})`,
      })),
      { id: "date", label: "A date…" },
    ],
    [publishedRows],
  );
  const sinceUsable = publishedRows.length >= 2;
  const since = !sinceUsable
    ? null
    : sinceChoice === "date"
      ? sinceDate || null
      : sinceChoice.startsWith("v")
        ? day(rows.find((r) => `v${r.versionNo}` === sinceChoice)?.capturedAt ?? "") || null
        : null;
  const range = since ? sinceRange(publishedRows, since) : null;

  // Fetch clauses for every published version and the comparison with its previous published version.
  const { details, comparisons, needDetail, needComparison } = cache;
  useEffect(() => {
    for (const row of publishedRows) {
      if (!details.has(row.versionNo)) needDetail(row.versionNo);
      if (row.previousVersionNo != null && !comparisons.has(`${row.previousVersionNo}-${row.versionNo}`))
        needComparison(row.previousVersionNo, row.versionNo);
    }
    if (pair.from && pair.to && !comparisons.has(`${pair.from.versionNo}-${pair.to.versionNo}`))
      needComparison(pair.from.versionNo, pair.to.versionNo);
  }, [publishedRows, details, comparisons, needDetail, needComparison, pair.from, pair.to]);

  // One character scale per document: its longest published version fills the strip.
  const longestChars = Math.max(
    0,
    ...publishedRows.map((r) => {
      const detail = details.get(r.versionNo);
      return isLoaded(detail) ? docLength(detail.clauses.map((c) => ({ length: c.text.length }))) : 0;
    }),
  );

  const pairKey = pair.from && pair.to ? `${pair.from.versionNo}-${pair.to.versionNo}` : "";
  const pairComparison = pairKey ? comparisons.get(pairKey) : undefined;
  const listRows = useMemo(
    () => (isLoaded(pairComparison) ? changeRows(pairComparison.changes) : undefined),
    [pairComparison],
  );

  // Hovering a change row lifts its tick in the To row and the old clause's tick in the From row.
  const [lift, setLift] = useState<{ to?: string; from?: string } | null>(null);
  const liftTo = useMemo(() => new Set(lift?.to ? [lift.to] : []), [lift]);
  const liftFrom = useMemo(() => new Set(lift?.from ? [lift.from] : []), [lift]);

  const views: RowView[] = rows.map((row) => {
    const date = formatDate(row.capturedAt);
    const proof = proofOf(row);
    const base = { versionNo: row.versionNo, date, dateIso: row.capturedAt, proof };
    if (!published(row.status)) {
      const statusWords = UNPUBLISHED_WORDS[row.status] ?? "Not published yet";
      return {
        ...base,
        kind: "unpublished" as const,
        pickable: false,
        statusWords,
        loading: false,
        size: "Not published",
        summary: `${date}, version ${row.versionNo}, ${statusWords.toLowerCase()}, so it cannot be compared, ${PROOF_SPOKEN[proof]}.`,
        outside: false,
      };
    }
    const detail = details.get(row.versionNo);
    const prevKey = row.previousVersionNo != null ? `${row.previousVersionNo}-${row.versionNo}` : null;
    const comparison = prevKey ? comparisons.get(prevKey) : undefined;
    const clauses = isLoaded(detail)
      ? alignRow(detail.clauses, isLoaded(comparison) ? changeInfo(comparison.changes) : new Map())
      : undefined;
    const outside = Boolean(range && !range.inRange.has(row.versionNo));
    let size: string | undefined;
    let changes: string | undefined;
    let under: string | undefined;
    if (detail instanceof Error) changes = "Clauses could not load.";
    else if (detail) {
      size = plural(detail.clauses.length, "clause");
      if (!prevKey) {
        changes = "First published version";
        const covers = topConcepts(detail.clauses);
        under = covers.length ? `Covers: ${covers.join(", ")}` : undefined;
      } else if (comparison instanceof Error) changes = "Changes could not load.";
      else if (comparison) {
        changes = countWords(changeCounts(comparison.changes)) || "No clause changed";
        const names = [
          ...new Set(
            (row.changedCategories?.length ? row.changedCategories : comparison.categories).map((c) => c.label),
          ),
        ];
        under = names.join(", ") || undefined;
      }
    }
    const loading = !detail || Boolean(prevKey && !comparison);
    const role = pickRole(pick, row.versionNo, pickables);
    const cut =
      range && range.baseline?.versionNo === row.versionNo && since
        ? `Since ${formatDate(since)}: ${range.inRange.size} of ${plural(publishedRows.length, "published version")} in range`
        : undefined;
    const said = [size, changes, under].filter(Boolean).join(", ");
    return {
      ...base,
      kind: "published" as const,
      pickable: comparable,
      clauses,
      loading,
      size,
      changes: outside ? "Outside “since”" : changes,
      under,
      verifyTo:
        proof === "anchored"
          ? `/verify?service=${encodeURIComponent(slug)}&version=${row.versionNo}`
          : undefined,
      summary: `${date}, version ${row.versionNo}, ${PROOF_SPOKEN[proof]}${said ? `, ${said}` : ""}${outside ? ", outside “since”" : ""}.`,
      role,
      outside,
      cut,
      lifted: role === "To" ? liftTo : role === "From" ? liftFrom : undefined,
    };
  });

  const writePair = useCallback(
    (next: PickState) => {
      setPick(next);
      const { from, to } = pickedPair(next, pickables);
      setParams(
        (now) => {
          const p = new URLSearchParams(now);
          p.set("doc", doc.key);
          p.set("from", from ? String(from.versionNo) : "");
          if (to) p.set("to", String(to.versionNo));
          else p.delete("to");
          return p;
        },
        { replace: true, preventScrollReset: true },
      );
    },
    [pickables, setParams, doc.key],
  );

  const onPick = (versionNo: number) => writePair(togglePick(pick, versionNo, pickables));

  // A changed tick jumps to its row in the change list; when the list shows another pair, the
  // pair switches to (the version before, this version) first and the jump follows when it loads.
  const [pendingJump, setPendingJump] = useState<string | null>(null);
  const jumpTo = useCallback((id: string) => {
    const el = document.getElementById(`chg-${id}`);
    if (!el) return false;
    el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
    el.focus({ preventScroll: true });
    el.classList.remove("is-flash");
    void el.offsetWidth;
    el.classList.add("is-flash");
    window.setTimeout(() => el.classList.remove("is-flash"), 700);
    return true;
  }, []);
  const onJump = (versionNo: number, ids: string[]) => {
    const inList = ids.find((id) => listRows?.some((r) => r.id === id));
    if (inList && jumpTo(inList)) return;
    const row = rows.find((r) => r.versionNo === versionNo);
    if (row?.previousVersionNo == null) return;
    writePair(initialPick(pickables, row.previousVersionNo, versionNo));
    setPendingJump(ids[0]);
  };
  const [orderBy, setOrderBy] = useState("document");
  useEffect(() => {
    if (!pendingJump || !listRows?.some((r) => r.id === pendingJump)) return;
    const frame = window.requestAnimationFrame(() => {
      jumpTo(pendingJump);
      setPendingJump(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pendingJump, listRows, jumpTo, orderBy]);

  const anyVersion = allRows.length > 0;
  const anyPublished = allRows.some((r) => published(r.status));

  return (
    <>
      {rows.length > 0 ? (
        <>
          <TrailKey compareHint={comparable} />
          <Trail
            rows={views}
            longestChars={longestChars}
            onPick={onPick}
            onJump={onJump}
            label={`${doc.name} versions, newest first`}
            cap={phone ? 3 : 5}
            footer={
              publishedRows.length === 1
                ? "Compare needs a second published version of this document."
                : publishedRows.length === 0
                  ? "Nothing published yet: no version of this document can be compared or quoted."
                  : undefined
            }
          />
        </>
      ) : (
        <p className="svc-none">
          {anyVersion
            ? `No version of the ${doc.name.toLowerCase()} captured yet. Captures run daily.`
            : "No version captured yet. Captures run daily."}
        </p>
      )}

      <AskBar
        slug={slug}
        appName={service.name}
        question={question}
        setQuestion={setQuestion}
        sinceChoice={sinceUsable ? sinceChoice : "any"}
        setSinceChoice={setSinceChoice}
        sinceDate={sinceDate}
        setSinceDate={setSinceDate}
        sinceOptions={sinceOptions}
        sinceUsable={sinceUsable}
        since={since}
        readCount={versionsRead(allRows, since)}
        anyVersion={anyVersion}
        anyPublished={anyPublished}
        docName={doc.name}
        docPublished={publishedRows.length}
      />

      {comparable && (
        <ComparePanel
          slug={slug}
          count={pair.count}
          from={fromRow}
          to={toRow}
          comparison={pairComparison}
          rows={listRows}
          orderBy={orderBy}
          setOrderBy={setOrderBy}
          onLift={setLift}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ ask */

const ASK_TIMEOUT = 60_000;

function AskBar({
  slug,
  appName,
  question,
  setQuestion,
  sinceChoice,
  setSinceChoice,
  sinceDate,
  setSinceDate,
  sinceOptions,
  sinceUsable,
  since,
  readCount,
  anyVersion,
  anyPublished,
  docName,
  docPublished,
}: {
  slug: string;
  appName: string;
  question: string;
  setQuestion: (value: string) => void;
  sinceChoice: string;
  setSinceChoice: (value: string) => void;
  sinceDate: string;
  setSinceDate: (value: string) => void;
  sinceOptions: { id: string; label: string }[];
  sinceUsable: boolean;
  since: string | null;
  readCount: number;
  anyVersion: boolean;
  anyPublished: boolean;
  /** The selected document and how many of its versions are published. */
  docName: string;
  docPublished: number;
}) {
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [questionError, setQuestionError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const askRef = useRef<HTMLButtonElement>(null);
  const run = useRef(0);
  useEffect(
    () => () => {
      run.current++; // leaving the page drops a late answer
    },
    [],
  );

  const help = !anyVersion
    ? `Nothing to ask about yet: no version of ${appName}’s policies has been captured.`
    : !anyPublished
      ? "Nothing published yet: answers can only quote published versions."
      : docPublished < 2
        ? `Answers report changes between published versions. ${appName} has ${
            docPublished === 1 ? "one published version" : "no published version"
          } of its ${docName.toLowerCase()} so far, so there is no change to report yet.`
        : "Answers quote the clauses they rely on.";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (asking || !anyPublished) return;
    const q = question.trim();
    if (!q) {
      setQuestionError("Type a question first.");
      inputRef.current?.focus();
      return;
    }
    setQuestionError("");
    setError("");
    setAsking(true);
    const id = ++run.current;
    try {
      const answer = await Promise.race([
        api.ask(slug, q, since ?? undefined),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error("no answer within a minute")), ASK_TIMEOUT),
        ),
      ]);
      if (id !== run.current) return;
      const search = new URLSearchParams({ q });
      if (since) search.set("since", since);
      navigate(`/service/${slug}/answer?${search}`, { state: { answer, q, since: since ?? "" } });
    } catch (failure: unknown) {
      if (id !== run.current) return;
      setAsking(false);
      setError(`The answer could not load (${errorMessage(failure)}). Your question is kept: try Ask again.`);
      window.setTimeout(() => askRef.current?.focus(), 0);
    }
  };

  const reading =
    readCount > 0
      ? `Reading ${plural(readCount, "published version")}…`
      : `Looking for published versions of ${appName}’s policies…`;
  const locked = !anyPublished;

  return (
    <form className="askbar" onSubmit={submit} noValidate aria-describedby="ask-help">
      <TextField
        className="askbar-question"
        label={`Ask about ${appName}`}
        placeholder="What changed about my location data…"
        value={question}
        onChange={(value) => {
          setQuestion(value);
          setQuestionError("");
        }}
        isReadOnly={asking}
        isDisabled={locked}
        error={questionError}
        inputRef={inputRef}
        autoComplete="off"
        name="question"
        slashFocus
        aria-describedby="ask-help"
      />
      <div className="askbar-side">
        <Select
          className="askbar-since"
          label="Since"
          options={sinceOptions}
          value={sinceChoice}
          onChange={setSinceChoice}
          isDisabled={!sinceUsable || asking || locked}
          describedBy="ask-help"
        />
        <Button
          type="submit"
          variant="primary"
          className="askbar-submit"
          isLoading={asking}
          loadingLabel="Asking…"
          isDisabled={locked}
          buttonRef={askRef}
          aria-describedby="ask-help"
        >
          Ask
        </Button>
      </div>
      {sinceChoice === "date" && sinceUsable && (
        <DatePicker
          className="askbar-date"
          label="Since date"
          value={sinceDate}
          onChange={setSinceDate}
          isDisabled={asking}
        />
      )}
      <div className="askbar-notes">
        <div className="askbar-progress">{asking && <ProgressLine label={reading} />}</div>
        <p className="askbar-live" aria-live="polite">
          {asking ? reading : ""}
        </p>
        {error && (
          <p className="ui-error askbar-error" role="alert">
            <ErrorMark />
            <span>{error}</span>
          </p>
        )}
        <p className="askbar-help" id="ask-help" data-reason={locked || undefined}>
          {help}
        </p>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ compare */

const CHANGE_WORD = { added: "Added", removed: "Removed", modified: "Changed" } as const;
const ORDER_OPTIONS = [
  { id: "document", label: "In document order" },
  { id: "category", label: "By category" },
];

function ComparePanel({
  slug,
  count,
  from,
  to,
  comparison,
  rows,
  orderBy,
  setOrderBy,
  onLift,
}: {
  slug: string;
  count: number;
  from?: Row;
  to?: Row;
  comparison?: Comparison | Error;
  rows?: ChangeRow[];
  orderBy: string;
  setOrderBy: (value: string) => void;
  onLift: (lift: { to?: string; from?: string } | null) => void;
}) {
  const label = (row: Row) => `${formatDate(row.capturedAt)} (v${row.versionNo})`;
  const message =
    count === 0
      ? "Pick two published versions in the trail to compare."
      : count === 1
        ? "Pick one more published version to compare."
        : "";
  const data = comparison && !(comparison instanceof Error) ? comparison : undefined;
  const counts = data ? changeCounts(data.changes) : undefined;
  const said = counts ? countWords(counts) : "";
  const announce = message
    ? message
    : data && from && to
      ? `Comparing ${label(from)} to ${label(to)}: ${said || "no clause changed"}`
      : "";
  const groups = useMemo(() => (data && orderBy === "category" ? groupByCategory(data) : null), [data, orderBy]);

  return (
    <section className="cmp" aria-labelledby="cmp-title">
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      {message || !from || !to ? (
        <>
          <h2 className="cmp-title" id="cmp-title">
            Changes
          </h2>
          <p className="cmp-message">{message}</p>
        </>
      ) : (
        <>
          <div className="cmp-head">
            <h2 className="cmp-title" id="cmp-title">
              Changes from {label(from)} to {label(to)}
            </h2>
            {said && <p className="cmp-counts">{said}</p>}
            <a
              className="cmp-export"
              download
              href={apiUrl(
                `/services/${encodeURIComponent(slug)}/compare.ttl?from=${from.versionNo}&to=${to.versionNo}`,
              )}
            >
              Export Turtle (RDF)
            </a>
          </div>
          {comparison instanceof Error ? (
            <p className="ui-error" role="alert">
              <ErrorMark />
              <span>
                This comparison could not load ({comparison.message}). Pick the versions again to retry.
              </span>
            </p>
          ) : !data || !rows ? (
            <div className="cmp-loading" aria-busy="true">
              <p className="sr-only" role="status">
                Comparing versions…
              </p>
              <TextBar width="220px" />
              <TextBar width="100%" />
              <TextBar width="72%" />
            </div>
          ) : rows.length === 0 ? (
            <p className="cmp-message">
              No clause changed between {formatDate(from.capturedAt)} and {formatDate(to.capturedAt)}.
            </p>
          ) : (
            <>
              <SegmentedChoice
                className="cmp-order"
                label="Show the changes"
                hideLabel
                options={ORDER_OPTIONS}
                value={orderBy}
                onChange={setOrderBy}
              />
              {groups ? (
                <div className="cmp-groups">
                  {groups.map((group) => (
                    <section className="cmp-group" key={group.id} aria-labelledby={`cmp-${group.id}`}>
                      <h3 className="cmp-group-title" id={`cmp-${group.id}`}>
                        {group.label}
                      </h3>
                      <ol className="cmp-list">
                        {group.rows.map((row) => (
                          <ChangeItem key={row.id} row={row} also={row.also} onLift={onLift} />
                        ))}
                      </ol>
                    </section>
                  ))}
                </div>
              ) : (
                <ol className="cmp-list">
                  {rows.map((row) => (
                    <ChangeItem key={row.id} row={row} onLift={onLift} />
                  ))}
                </ol>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

function ChangeItem({
  row,
  also,
  onLift,
}: {
  row: ChangeRow;
  also?: string[];
  onLift: (lift: { to?: string; from?: string } | null) => void;
}) {
  const lift = () => onLift({ to: row.newClause?.id, from: row.oldClause?.id });
  // A category that is also one of the row's concepts is already named on the line.
  also = also?.filter((label) => !row.concepts.includes(label));
  return (
    <li
      className="chg"
      id={`chg-${row.id}`}
      tabIndex={-1}
      onMouseEnter={lift}
      onMouseLeave={() => onLift(null)}
      onFocus={lift}
      onBlur={() => onLift(null)}
    >
      <p className="chg-meta">
        <span className="chg-word">{CHANGE_WORD[row.changeType]}</span>
        <code className="chg-id" translate="no">
          {row.id}
        </code>
        {(row.concepts.length > 0 || (also && also.length > 0)) && (
          <span className="chg-concepts">
            {row.concepts.join(", ")}
            {also && also.length > 0 && (
              <>
                {row.concepts.length > 0 ? " · " : ""}Also: {also.join(", ")}
              </>
            )}
          </span>
        )}
      </p>
      <p className="chg-text">
        <ClauseDiff before={row.oldClause?.text} after={row.newClause?.text} />
      </p>
    </li>
  );
}
