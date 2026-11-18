import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  ViewTransition,
  type FormEvent,
} from "react";
import { useLocation, useParams, useSearchParams } from "react-router-dom";
import { api, apiUrl, sourceHref, type Comparison, type Service, type Timeline, type Version } from "../lib/api";
import { memoApi, memoKey, recall } from "../lib/memo";
import { changeName, QUESTION_NAME, stripName } from "../lib/motion";
import { errorMessage, formatDate, plural, published, shortUrl, versionDate } from "../lib/helpers";
import {
  accentPlan,
  alignRow,
  changeCounts,
  changeInfo,
  connectorPairs,
  countWords,
  defaultDocument,
  docLength,
  readByDocument,
  sideCounts,
  sideInfo,
  sinceRange,
  splitDocuments,
  topConcepts,
  type Side,
  type TrailDocument,
} from "../lib/trail";
import { oneVersionNotice, singlePublished } from "../lib/answer";
import { answerHref, choiceFor, sinceFor, sinceOptions as sinceOptionsOf, withAsk } from "../lib/ask";
import { changeRows, groupByCategory, type ChangeRow } from "../lib/changes";
import { initialPick, pickedPair, pickRole, togglePick, type PickState } from "../lib/pick";
import { Trail, TrailKey, TrailSkeleton, type RowView } from "../components/trail/Trail";
import {
  isLoaded,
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
import { SITE_TITLE } from "../components/ui/load";
import { ExternalArrow } from "../components/ui/icons";
import { scrollToAndSweep, transitionAs, useGo } from "../components/ui/motion";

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

/* ------------------------------------------------------------------ data */

interface PageData {
  service: Service;
  rows: Row[];
}

function pageData(service: Service, all: Version[] | null): PageData {
  const byNo = new Map<number, Row>(service.timeline.map((t) => [t.versionNo, t]));
  for (const version of all ?? []) if (!byNo.has(version.versionNo)) byNo.set(version.versionNo, version);
  return { service, rows: [...byNo.values()] };
}

/** What this session already fetched for the app (Home, an earlier visit): drawn on the first render. */
function remembered(slug: string): PageData | undefined {
  const service = recall<Service>(memoKey.service(slug));
  return service ? pageData(service, recall<Version[]>(memoKey.versions(slug)) ?? null) : undefined;
}

/**
 * Timeline (published versions with their change data) plus every captured version for the dashed
 * rows. Starts from the session memo when it has the app, so the page (and the strip shared with
 * the page before) is there on its first render; the API answer then refreshes it.
 */
function usePageData(slug: string) {
  const [state, setState] = useState<{ slug: string; data?: PageData; error?: string }>(() => ({
    slug,
    data: remembered(slug),
  }));
  useEffect(() => {
    let live = true;
    setState((now) => (now.slug === slug && now.data ? now : { slug, data: remembered(slug) }));
    Promise.all([memoApi.service(slug), memoApi.versions(slug).catch(() => null)])
      .then(([service, all]) => {
        if (!live) return;
        const fresh = pageData(service, all);
        setState((now) =>
          now.slug === slug && now.data && JSON.stringify(now.data) === JSON.stringify(fresh)
            ? now
            : { slug, data: fresh },
        );
      })
      .catch((error: unknown) => live && setState((now) => (now.data ? now : { slug, error: errorMessage(error) })));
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
  // The question asked last (?q=), so Back from the answer and "Change the question" restore it.
  const [question, setQuestion] = useState(() => params.get("q") ?? "");
  const cache = useTrailCache(slug);

  const service = page.data?.service;
  useEffect(() => {
    document.title = service ? `${service.name} | ${SITE_TITLE}` : SITE_TITLE;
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

  // Document tabs are lateral: the panel cross-fades (the tab underline slides on its own).
  const selectDoc = (key: string) =>
    transitionAs("nav-lateral", () =>
      setParams(
        (now) => {
          const next = new URLSearchParams(now);
          next.set("doc", key);
          next.delete("from");
          next.delete("to");
          return next;
        },
        { replace: true, preventScrollReset: true },
      ),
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
            <a className="svc-source" href={sourceHref(current.sourceUrl)} target="_blank" rel="noreferrer">
              <span translate="no">{shortUrl(current.sourceUrl)}</span>
              <ExternalArrow />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </header>
        {/* One panel, for the selected document: switching swaps its content in place (no second
            panel kept for an exit), and the swap cross-fades. The boundary sits inside the panel:
            react-aria renders the rest of <Tabs> a second time off-document to collect the tabs. */}
        {current && (
          <TabPanel id={current.key}>
            <ViewTransition update={{ "nav-lateral": "vt-fade", default: "none" }} default="none">
              <div className="svc-doc">
                <DocumentView
                  key={current.key}
                  slug={slug}
                  service={service}
                  doc={current}
                  allRows={page.data!.rows}
                  cache={cache}
                  question={question}
                  setQuestion={setQuestion}
                />
              </div>
            </ViewTransition>
          </TabPanel>
        )}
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
  // While an answer is being read, the in-range strips carry the scan line.
  const [asking, setAsking] = useState(false);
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

  // Since: "Any time", one option per published version except the newest, or "A date…"; the
  // choice asked last comes back from ?since= (Back from the answer, "Change the question").
  const [askedSince] = useState(() => choiceFor(params.get("since"), publishedRows));
  const [sinceChoice, setSinceChoice] = useState(askedSince.choice);
  const [sinceDate, setSinceDate] = useState(askedSince.date);
  const sinceOptions = useMemo(() => sinceOptionsOf(publishedRows), [publishedRows]);
  const sinceUsable = publishedRows.length >= 2;
  const since = sinceUsable ? sinceFor(sinceChoice, sinceDate, publishedRows) : null;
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

  // Hovering a change row selects its tick in the To row and the old clause's tick in the From row.
  const [lift, setLift] = useState<{ to?: string; from?: string } | null>(null);
  const liftTo = useMemo(() => new Set(lift?.to ? [lift.to] : []), [lift]);
  const liftFrom = useMemo(() => new Set(lift?.from ? [lift.from] : []), [lift]);

  // Accents describe the comparison on screen (lib/trail accentPlan): From/To from the pair, the
  // other rows their own changes since the version before, dimmed.
  const comparing = Boolean(pair.from && pair.to);
  const plan = accentPlan(
    publishedRows,
    comparing ? { from: pair.from?.versionNo, to: pair.to?.versionNo } : {},
  );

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
    const accent = plan.get(row.versionNo) ?? { source: null, dim: false };
    const source = accent.source;
    const comparison = source ? comparisons.get(`${source.from}-${source.to}`) : undefined;
    const inPair = comparing && !accent.dim;
    const side: Side = source?.side ?? "new";
    const relative = inPair && source ? (side === "new" ? `since v${source.from}` : `in v${source.to}`) : undefined;
    const clauses = isLoaded(detail)
      ? alignRow(
          detail.clauses,
          isLoaded(comparison) ? (inPair ? sideInfo(comparison.changes, side, relative) : changeInfo(comparison.changes)) : new Map(),
        )
      : undefined;
    const outside = Boolean(range && !range.inRange.has(row.versionNo));
    let size: string | undefined;
    let changes: string | undefined;
    let under: string | undefined;
    if (detail instanceof Error) changes = "Clauses could not load.";
    else if (detail) {
      size = plural(detail.clauses.length, "clause");
      if (!source) {
        changes = "No earlier published version";
        const covers = topConcepts(detail.clauses);
        under = covers.length ? `Covers: ${covers.join(", ")}` : undefined;
      } else if (comparison instanceof Error) changes = "Changes could not load.";
      else if (comparison) {
        if (inPair) {
          // From/To: the counts of this side of the pair, so the words match the accents.
          const words = countWords(sideCounts(comparison.changes, side));
          const which = side === "new" ? `since v${source.from}` : `by v${source.to}`;
          changes = words
            ? `${words} ${which}`
            : side === "new"
              ? `No clause added or changed ${which}`
              : `No clause removed or changed ${which}`;
          const skip = side === "new" ? "removed" : "added";
          under =
            [
              ...new Set(
                comparison.categories
                  .filter((c) => c.changes.some((change) => change.changeType !== skip))
                  .map((c) => c.label),
              ),
            ].join(", ") || undefined;
        } else {
          changes = countWords(changeCounts(comparison.changes)) || "No clause changed";
          const names = [
            ...new Set(
              (row.changedCategories?.length ? row.changedCategories : comparison.categories).map((c) => c.label),
            ),
          ];
          under = names.join(", ") || undefined;
        }
      }
    }
    const loading = !detail || Boolean(source && !comparison);
    const role = pickRole(pick, row.versionNo, pickables);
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
      dim: accent.dim,
      cut: Boolean(range && since && range.baseline?.versionNo === row.versionNo),
      selected: role === "To" ? liftTo : role === "From" ? liftFrom : undefined,
      stripName: stripName(slug, row.versionNo),
    };
  });

  // Connectors between adjacent, undimmed published rows (the comparison with the row below).
  const links = connectorPairs(
    rows.map((row, i) => ({
      versionNo: row.versionNo,
      previousVersionNo: row.previousVersionNo,
      published: published(row.status),
      dim: Boolean(views[i].dim || views[i].outside),
    })),
    (from, to) => {
      const comparison = comparisons.get(`${from}-${to}`);
      return isLoaded(comparison) ? comparison.changes : undefined;
    },
  );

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

  // Asking keeps the question and Since in this page's address, so Back from the answer restores them.
  const rememberAsk = useCallback(
    (q: string, asked: string | null) =>
      setParams((now) => withAsk(now, q, asked), { replace: true, preventScrollReset: true }),
    [setParams],
  );

  // A changed tick jumps to its row in the change list; when the list shows another pair, the
  // pair switches to (the version before, this version) first and the jump follows when it loads.
  const [pendingJump, setPendingJump] = useState<string | null>(null);
  // The row is brought into view and a band sweeps across it once it is there.
  const jumpTo = useCallback((id: string) => {
    const el = document.getElementById(`chg-${id}`);
    if (!el) return false;
    el.focus({ preventScroll: true });
    scrollToAndSweep(el);
    return true;
  }, []);
  const onJump = (versionNo: number, ids: string[]) => {
    // A From-row tick is an old clause: its change row is the one whose old side it is.
    const inList = ids
      .map((id) => listRows?.find((r) => r.id === id || r.oldClause?.id === id)?.id)
      .find((id): id is string => Boolean(id));
    if (inList && jumpTo(inList)) return;
    const row = rows.find((r) => r.versionNo === versionNo);
    if (row?.previousVersionNo == null) return;
    writePair(initialPick(pickables, row.previousVersionNo, versionNo));
    setPendingJump(ids[0]);
  };
  const [orderBy, setOrderByNow] = useState("document");
  // Same rows, new arrangement: the switch runs as a transition so each row glides to its place.
  const setOrderBy = useCallback((value: string) => startTransition(() => setOrderByNow(value)), []);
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
  // Ask answers once any document of the app has two published versions; until then it says so.
  const single = anyPublished ? singlePublished(service.policyUrls, allRows) : null;
  const read = readByDocument(allRows, since);
  const readCount = read.reduce((sum, d) => sum + d.count, 0);
  const sinceCaption =
    range && since
      ? `Since ${formatDate(since)}: ${range.inRange.size} of ${plural(publishedRows.length, "published version")} in range`
      : undefined;

  return (
    <>
      {rows.length > 0 ? (
        <>
          <TrailKey
            changed={
              publishedRows.length < 2
                ? null
                : comparing
                  ? "differs between From and To"
                  : "changed since the version before"
            }
            sinceSlot={sinceUsable}
            since={sinceCaption}
          />
          <Trail
            rows={views}
            longestChars={longestChars}
            onPick={onPick}
            onJump={onJump}
            label={`${doc.name} versions, newest first`}
            cap={phone ? 3 : 5}
            instruction={comparable ? "Select two versions to compare them." : undefined}
            links={links}
            scanning={asking}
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
        readCount={readCount}
        readDocs={read.length}
        anyVersion={anyVersion}
        anyPublished={anyPublished}
        notice={single ? oneVersionNotice(service.name, single) : undefined}
        docName={doc.name}
        docPublished={publishedRows.length}
        onAsk={rememberAsk}
        onAsking={setAsking}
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
  readDocs,
  anyVersion,
  anyPublished,
  notice,
  docName,
  docPublished,
  onAsk,
  onAsking,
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
  /** Published versions the ask reads (the since caption's count) and how many documents they span. */
  readCount: number;
  readDocs: number;
  anyVersion: boolean;
  anyPublished: boolean;
  /** No document has two published versions yet: what Ask would say, said before it is pressed. */
  notice?: string;
  /** The selected document and how many of its versions are published. */
  docName: string;
  docPublished: number;
  /** Called as a question is sent: the page keeps it (and Since) in its address. */
  onAsk: (question: string, since: string | null) => void;
  /** Whether an answer is being read (the trail's scan line follows it). */
  onAsking: (asking: boolean) => void;
}) {
  const go = useGo();
  const location = useLocation();
  const [asking, setAsking] = useState(false);
  useEffect(() => onAsking(asking), [asking, onAsking]);
  // The field is the answer heading's other end only when it matters: while a question is out
  // (it flies into the heading) and when "Change the question" brought it back.
  const [cameBack] = useState(() => Boolean((location.state as { edit?: boolean } | null)?.edit));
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
  // "Change the question" on the Answer page lands here with the question restored: put the caret in it.
  useEffect(() => {
    if ((location.state as { edit?: boolean } | null)?.edit) inputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  const locked = !anyPublished;
  const blocked = locked || Boolean(notice);
  const help = !anyVersion
    ? `Nothing to ask about yet: no version of ${appName}’s policies has been captured.`
    : !anyPublished
      ? "Nothing published yet: answers can only quote published versions."
      : notice
        ? ""
        : docPublished < 2
          ? `The ${docName.toLowerCase()} has ${docPublished === 1 ? "one published version" : "no published version"} so far, so answers cover ${appName}’s other documents.`
          : "";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (asking || blocked) return;
    const q = question.trim();
    if (!q) {
      setQuestionError("Type a question first.");
      inputRef.current?.focus();
      return;
    }
    setQuestionError("");
    setError("");
    setAsking(true);
    onAsk(q, since);
    const id = ++run.current;
    try {
      const answer = await Promise.race([
        api.ask(slug, q, since ?? undefined),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error("no answer within a minute")), ASK_TIMEOUT),
        ),
      ]);
      if (id !== run.current) return;
      // The scan stops the moment the answer arrives; the question flies into the answer's heading.
      onAsking(false);
      go(answerHref(slug, q, since), "forward", { state: { answer, q, since: since ?? "" } });
    } catch (failure: unknown) {
      if (id !== run.current) return;
      setAsking(false);
      setError(`The answer could not load (${errorMessage(failure)}). Your question is kept: try Ask again.`);
      window.setTimeout(() => askRef.current?.focus(), 0);
    }
  };

  // The same count as the since caption: every published version in range.
  const reading =
    readCount > 0
      ? `Reading ${plural(readCount, "published version")}${readDocs > 1 ? ` of ${readDocs} documents` : ""}…`
      : `Looking for published versions of ${appName}’s policies…`;
  const describedBy = notice ? "ask-notice" : "ask-help";

  return (
    <form className="askbar" onSubmit={submit} noValidate aria-describedby={describedBy}>
      {notice && (
        <p className="askbar-notice" id="ask-notice">
          <strong>No change to report yet.</strong> {notice}
        </p>
      )}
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
        transitionName={asking || cameBack ? QUESTION_NAME : null}
        aria-describedby={describedBy}
      />
      <div className="askbar-side">
        <Select
          className="askbar-since"
          label="Since"
          options={sinceOptions}
          value={sinceChoice}
          onChange={setSinceChoice}
          isDisabled={!sinceUsable || asking || blocked}
          describedBy={describedBy}
        />
        <Button
          type="submit"
          variant="primary"
          className="askbar-submit"
          isLoading={asking}
          loadingLabel="Asking…"
          isDisabled={blocked}
          buttonRef={askRef}
          aria-describedby={describedBy}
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
  const label = (row: Row) => versionDate(row.capturedAt, row.versionNo);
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
                          <ViewTransition key={row.id} name={changeName(row.id)} share="vt-glide" default="none">
                            <ChangeItem row={row} also={row.also} onLift={onLift} />
                          </ViewTransition>
                        ))}
                      </ol>
                    </section>
                  ))}
                </div>
              ) : (
                <ol className="cmp-list">
                  {rows.map((row) => (
                    <ViewTransition key={row.id} name={changeName(row.id)} share="vt-glide" default="none">
                      <ChangeItem row={row} onLift={onLift} />
                    </ViewTransition>
                  ))}
                </ol>
              )}
              <p className="cmp-export">
                <a
                  download
                  href={apiUrl(
                    `/services/${encodeURIComponent(slug)}/compare.ttl?from=${from.versionNo}&to=${to.versionNo}`,
                  )}
                >
                  Download this comparison
                </a>{" "}
                (RDF Turtle file)
              </p>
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
      className="chg sweepable"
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
