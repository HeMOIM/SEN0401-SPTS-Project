import { useEffect, useRef, useState } from "react";
import { api, type CrawlRun, type TrackedService } from "../../lib/api";
import {
  checkedWhen,
  documentResults,
  isFinal,
  isWaiting,
  nextPoll,
  phaseWords,
  rawLog,
  runFingerprint,
  runResult,
  triggerWords,
  versionStateWords,
  waitingWords,
  wordCount,
  type DocResult,
} from "../../lib/crawl";
import { errorMessage } from "../../lib/helpers";
import { Disclosure, ProgressLine } from "../ui/Overlay";
import { ErrorLine, ErrorMark } from "../ui/Marks";

/** A crawl run being followed under its app's row. */
export interface Followed {
  run: CrawlRun;
  /** When following began (ms), and when the run was first seen finished. */
  since: number;
  finishedAt: number | null;
  /** The last poll failed; the next one is already scheduled. */
  lost: boolean;
  /** Following ended with a version still waiting (2 minutes), or the run never finished. */
  stopped: boolean;
  beat: number;
}

const finished = (run: CrawlRun | null | undefined) => (run && isFinal(run.outcome) ? run : null);

function followed(run: CrawlRun): Followed {
  const now = Date.now();
  return { run, since: now, finishedAt: isFinal(run.outcome) ? now : null, lost: false, stopped: false, beat: 0 };
}

/**
 * Follows an app's crawl run: every 1.5s until it finishes, then every 5s for up to 2 minutes while
 * a version it captured waits for the AI step. A run already in progress when the page loads is
 * picked up too. `onChange` runs when a followed run finishes or a version it captured moves on, so
 * the page can reload the queue.
 */
export function useCrawlFollow(token: string, service: TrackedService, onChange: () => void) {
  const [live, setLive] = useState<Followed | null>(null);
  const [lastFinished, setLastFinished] = useState<CrawlRun | null>(() => finished(service.lastCrawl));
  const changed = useRef(onChange);
  const seen = useRef("");
  useEffect(() => {
    changed.current = onChange;
  });

  // The app list is reloaded after every action: a newer finished run wins, a run in progress is followed.
  const last = service.lastCrawl;
  useEffect(() => {
    if (!last) return;
    if (isFinal(last.outcome)) setLastFinished((now) => (!now || last.id >= now.id ? last : now));
    else setLive((now) => (now && now.run.id >= last.id ? now : followed(last)));
  }, [last]);

  useEffect(() => {
    if (!live || live.stopped) return;
    const wait = nextPoll(live.run, live.since, live.finishedAt, Date.now());
    if (wait === null) {
      const waiting = !isFinal(live.run.outcome) || live.run.newVersions.some(isWaiting);
      if (waiting) setLive({ ...live, stopped: true });
      return;
    }
    const id = live.run.id;
    const timer = window.setTimeout(() => {
      api.crawlRun(token, id).then(
        (run) =>
          setLive((now) =>
            now && now.run.id === id
              ? { ...now, run, lost: false, finishedAt: now.finishedAt ?? (isFinal(run.outcome) ? Date.now() : null) }
              : now,
          ),
        () => setLive((now) => (now && now.run.id === id ? { ...now, lost: true, beat: now.beat + 1 } : now)),
      );
    }, wait);
    return () => window.clearTimeout(timer);
  }, [live, token]);

  // Something the reader can see moved on: keep the quiet line and the queue in step.
  useEffect(() => {
    if (!live) return;
    const print = runFingerprint(live.run);
    if (print === seen.current) return;
    const first = !seen.current;
    seen.current = print;
    if (!isFinal(live.run.outcome)) return;
    setLastFinished((now) => (!now || live.run.id >= now.id ? live.run : now));
    if (!first) changed.current();
  }, [live]);

  return {
    live,
    lastFinished,
    start: (run: CrawlRun) => {
      seen.current = "";
      setLive(followed(run));
    },
  };
}

/* ------------------------------------------------------------------ the live status */

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function docWords(doc: DocResult): string {
  switch (doc.state) {
    case "queued":
      return "Queued";
    case "fetching":
      return "Fetching…";
    case "waiting":
      return "Next";
    case "unchanged":
      return doc.words ? `Unchanged (${wordCount(doc.words)})` : "Unchanged";
    case "new":
      return `New version ${doc.versionNo}${doc.version ? `: ${versionStateWords(doc.version.status)}` : ""}`;
    case "failed":
      return `${capitalise(doc.short ?? "could not be fetched")}.`;
    case "missed":
      return "Not reached in this check";
  }
}

/** The document's mark, in the trail's own terms: a grey tick is unchanged, an accent tick changed. */
function DocMark({ state }: { state: DocResult["state"] }) {
  if (state === "failed") return <ErrorMark />;
  return <span className="rvw-doc-mark" data-state={state} aria-hidden="true" />;
}

function DocLine({ doc }: { doc: DocResult }) {
  const why = doc.state === "failed" ? doc.why : doc.version && isWaiting(doc.version) ? waitingWords(doc.version.waitingReason) : "";
  return (
    <li className="rvw-doc" data-state={doc.state}>
      <DocMark state={doc.state} />
      <span className="rvw-doc-name">{doc.name}</span>
      {/* keyed by what it says, so a new state fades in instead of flickering */}
      <span className="rvw-doc-words" key={`${doc.state}-${doc.version?.status ?? ""}`}>
        {why && !docWords(doc).endsWith(".") ? `${docWords(doc)}.` : docWords(doc)}
        {why && <span className="rvw-doc-why"> {why}</span>}
      </span>
    </li>
  );
}

function CrawlStatus({ follow, urls }: { follow: Followed; urls: readonly string[] }) {
  const { run } = follow;
  const busy = !isFinal(run.outcome);
  const trigger = triggerWords(run);
  return (
    <div className="rvw-crawl" data-busy={busy || undefined}>
      <p className="rvw-crawl-head">
        <span className="rvw-crawl-trigger">{trigger}</span>
        <span className="rvw-crawl-sep" aria-hidden="true">
          {" · "}
        </span>
        <span className="rvw-crawl-phase" key={run.outcome}>
          {phaseWords(run)}
          {busy ? "…" : ""}
        </span>
      </p>
      {/* The track keeps its room after the run finishes, so the results never jump up. */}
      <div className="rvw-crawl-track">
        {busy && <ProgressLine label={`${trigger}: ${phaseWords(run)}`} className="rvw-crawl-progress" />}
      </div>
      <ul className="rvw-crawl-docs">
        {documentResults(run, urls).map((doc) => (
          <DocLine key={doc.url} doc={doc} />
        ))}
      </ul>
      {follow.lost && !follow.stopped && <p className="rvw-meta">Lost touch with the server for a moment; still trying.</p>}
      {follow.stopped && (
        <p className="rvw-meta">
          {busy
            ? "Still not finished after 10 minutes. Recent checks shows where it stands."
            : "Stopped following after 2 minutes. Recent checks shows where it stands."}
        </p>
      )}
    </div>
  );
}

/** The polite live region under a row: present (empty) from the start, so every change is read. */
export function LiveCrawl({ follow, urls }: { follow: Followed | null; urls: readonly string[] }) {
  return (
    <div className="rvw-crawl-live" role="status">
      {follow && <CrawlStatus key={follow.run.id} follow={follow} urls={urls} />}
    </div>
  );
}

/* ------------------------------------------------------------------ recent checks */

function RunItem({ run, urls }: { run: CrawlRun; urls: readonly string[] }) {
  const when = checkedWhen(run.endedAt ?? run.startedAt);
  const log = rawLog(run);
  return (
    <li className="rvw-run">
      <Disclosure
        className="rvw-run-disclosure"
        triggerClassName="rvw-run-trigger"
        title={
          <>
            <time className="rvw-run-when" dateTime={run.startedAt}>
              {when}
            </time>
            <span className="rvw-run-sep" aria-hidden="true">
              {" · "}
            </span>
            <span className="rvw-run-by">{triggerWords(run)}</span>
            <span className="rvw-run-sep" aria-hidden="true">
              {" · "}
            </span>
            <span className="rvw-run-result">{capitalise(runResult(run, urls))}</span>
          </>
        }
      >
        {log ? (
          <pre className="rvw-report rvw-run-log" tabIndex={0} aria-label={`Log of the check on ${when}`}>
            {log}
          </pre>
        ) : (
          <p className="rvw-meta">No log lines were kept for this check.</p>
        )}
      </Disclosure>
    </li>
  );
}

/** "Recent checks": the app's last five runs, loaded when opened and again when a followed run moves on. */
export function RecentChecks({
  token,
  service,
  stamp,
}: {
  token: string;
  service: TrackedService;
  /** Changes when the newest run changes, so an open list reloads. */
  stamp: string;
}) {
  const [open, setOpen] = useState(false);
  const [runs, setRuns] = useState<CrawlRun[] | null>(null);
  const [error, setError] = useState("");
  const slug = service.slug;
  useEffect(() => {
    if (!open) return;
    let alive = true;
    api.crawlRuns(token, slug, 5).then(
      (list) => {
        if (!alive) return;
        setRuns(list);
        setError("");
      },
      (err) => alive && setError(`Recent checks could not be loaded (${errorMessage(err)}). Close and open to try again.`),
    );
    return () => {
      alive = false;
    };
  }, [open, token, slug, stamp]);
  return (
    <Disclosure
      className="rvw-recent"
      title={
        <>
          Recent checks<span className="sr-only"> of {service.name}</span>
        </>
      }
      onExpandedChange={setOpen}
    >
      {runs === null ? (
        !error && <p className="rvw-meta">Loading recent checks…</p>
      ) : runs.length ? (
        <ol className="rvw-runs">
          {runs.map((run) => (
            <RunItem key={run.id} run={run} urls={service.policyUrls} />
          ))}
        </ol>
      ) : (
        <p className="rvw-meta">No checks yet.</p>
      )}
      <ErrorLine message={error} />
    </Disclosure>
  );
}
