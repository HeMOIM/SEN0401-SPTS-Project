import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
  ViewTransition,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  api,
  type Concept,
  type OperatorServices,
  type Queue,
  type ReviewClause,
  type ReviewVersion,
} from "../lib/api";
import { errorMessage, formatDate, plural, shortUrl } from "../lib/helpers";
import { isEditableTarget, moveIndex, queueCommand } from "../lib/keyboard";
import { ErrorNotice, Loading, Page, Skeleton, Spinner, Tags } from "../components/ui";
import { ConceptPicker } from "../components/ConceptPicker";
import { DropZone } from "../components/DropZone";
import { useToast } from "../components/Toasts";

const TOKEN_KEY = "clausetrail-token";

interface ReviewData {
  me: { id: number; name: string; role: string };
  queue: Queue;
  services: OperatorServices;
  concepts: Concept[];
}

type Run = <T>(
  key: string,
  action: () => Promise<T>,
  success: (result: T) => string,
  failure: (detail: string) => string,
) => Promise<boolean>;

function Kbd({ children }: { children: string }) {
  return <kbd aria-hidden="true">{children}</kbd>;
}

function ShortcutHints() {
  return (
    <p className="shortcuts" id="queue-shortcuts">
      <span className="sr-only">
        Keyboard shortcuts when a clause has focus: J or down arrow for the next clause, K or up arrow
        for the previous one, A to approve, R to reject, C to correct its concepts.
      </span>
      <span aria-hidden="true" className="shortcut">
        <Kbd>J</Kbd>
        <Kbd>K</Kbd> or <Kbd>↓</Kbd>
        <Kbd>↑</Kbd> move
      </span>
      <span aria-hidden="true" className="shortcut">
        <Kbd>A</Kbd> approve
      </span>
      <span aria-hidden="true" className="shortcut">
        <Kbd>R</Kbd> reject
      </span>
      <span aria-hidden="true" className="shortcut">
        <Kbd>C</Kbd> correct
      </span>
    </p>
  );
}

function FlaggedClause({
  clause,
  selected,
  correcting,
  concepts,
  busy,
  error,
  register,
  onSelect,
  onApprove,
  onReject,
  onCorrectToggle,
  onCorrectSave,
}: {
  clause: ReviewClause;
  selected: boolean;
  correcting: boolean;
  concepts: Concept[];
  busy: boolean;
  error?: string;
  register: (el: HTMLElement | null) => void;
  onSelect: () => void;
  onApprove: () => void;
  onReject: () => void;
  onCorrectToggle: (open: boolean) => void;
  onCorrectSave: (ids: string[]) => void;
}) {
  const [picked, setPicked] = useState(() => clause.concepts.map((c) => c.id));
  const labelId = `clause-${clause.id}-label`;
  return (
    <article
      ref={register}
      className="flagged"
      tabIndex={selected ? 0 : -1}
      data-selected={selected || undefined}
      aria-labelledby={labelId}
      aria-describedby="queue-shortcuts"
      aria-current={selected || undefined}
      aria-busy={busy || undefined}
      onFocus={onSelect}
    >
      <header className="flagged-head">
        <h4 id={labelId} className="flagged-id">
          <span className="sr-only">Clause </span>
          <code translate="no">{clause.clauseId}</code>
        </h4>
        <span className="confidence">
          Confidence <strong className="tabular">{Math.round(clause.confidence * 100)}%</strong>
        </span>
      </header>
      <p className="clause">{clause.text}</p>
      <div className="flagged-concepts">
        <span className="field-label">Proposed concepts</span>
        <Tags items={clause.concepts} label="Proposed concepts" />
      </div>
      <div className="flagged-actions">
        <button type="button" className="btn btn-secondary" disabled={busy} aria-keyshortcuts="A" onClick={onApprove}>
          {busy ? <Spinner /> : null}
          Approve <Kbd>A</Kbd>
        </button>
        <button type="button" className="btn btn-destructive" disabled={busy} aria-keyshortcuts="R" onClick={onReject}>
          Reject <Kbd>R</Kbd>
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy}
          aria-keyshortcuts="C"
          aria-expanded={correcting}
          onClick={() => onCorrectToggle(!correcting)}
        >
          Correct concepts <Kbd>C</Kbd>
        </button>
      </div>
      {correcting && (
        <form
          className="correct-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (picked.length) onCorrectSave(picked);
          }}
        >
          <ConceptPicker
            concepts={concepts}
            value={picked}
            onChange={setPicked}
            label={`Concepts for ${clause.clauseId}`}
            onEscape={() => onCorrectToggle(false)}
            autoFocus
          />
          <div className="form-actions">
            <button type="submit" className="btn btn-secondary" disabled={busy || picked.length === 0}>
              Save correction
            </button>
            <button type="button" className="btn-text" onClick={() => onCorrectToggle(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <ErrorNotice message={error} />
    </article>
  );
}

function VersionCard({
  version,
  hiddenCount,
  children,
  run,
  token,
  busyKey,
  errors,
}: {
  version: ReviewVersion;
  hiddenCount: number;
  children: ReactNode;
  run: Run;
  token: string;
  busyKey: string | null;
  errors: Record<string, string>;
}) {
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const pending = Math.max(0, version.pendingClauses - hiddenCount);
  const total = version.clauseCount;
  const reviewed = total - pending;
  const ready = pending === 0;
  const name = `${version.serviceName} version ${version.versionNo}`;
  const publishKey = `publish-${version.id}`,
    rejectKey = `reject-version-${version.id}`;
  const headingId = `version-${version.id}-title`;

  function reject(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim()) {
      setReasonError("Write a reason so the tracker knows why this version was rejected.");
      return;
    }
    void run(
      rejectKey,
      () => api.versionAction(token, version.id, "reject", reason.trim()),
      () => `Rejected ${name}`,
      (detail) => `${name} could not be rejected (${detail}). Reload the queue and try again.`,
    );
  }

  return (
    <article className="sheet version-card" data-ready={ready || undefined} aria-labelledby={headingId}>
      <header className="version-card-head">
        <h3 id={headingId}>{name}</h3>
        <p className="muted small">
          Captured <time dateTime={version.capturedAt}>{formatDate(version.capturedAt)}</time> from{" "}
          {shortUrl(version.sourceUrl)}
        </p>
      </header>
      <div className="progress">
        <p className="progress-label">
          <span className="tabular">
            {reviewed} of {total}
          </span>{" "}
          clauses reviewed
          {!ready && <span className="muted">, {plural(pending, "flagged clause")} left</span>}
        </p>
        <span className="progress-track" aria-hidden="true">
          <span className="progress-fill" style={{ width: `${total ? (reviewed / total) * 100 : 100}%` }} />
        </span>
      </div>
      {ready ? (
        <div className="ready">
          <h4 className="ready-title">
            <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
              <path d="M4.5 10.5l3.5 3.5 7.5-8.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
            </svg>
            Ready to publish
          </h4>
          <p>
            Every flagged clause is reviewed. Publishing makes {name} public and queues it for anchoring on
            Ethereum.
          </p>
          <button
            id={`publish-${version.id}`}
            type="button"
            className="btn btn-primary"
            disabled={busyKey === publishKey}
            onClick={() =>
              void run(
                publishKey,
                () => api.versionAction(token, version.id, "publish"),
                () => `Published ${name}`,
                (detail) => `${name} could not be published (${detail}). Reload the queue and try again.`,
              )
            }
          >
            {busyKey === publishKey && <Spinner />}
            Publish {name}
          </button>
          <ErrorNotice message={errors[publishKey]} />
        </div>
      ) : (
        <>
          {children}
          <p className="muted small publish-wait">
            Publishing opens once every flagged clause is approved, rejected or corrected.
          </p>
        </>
      )}
      <details className="reject-version">
        <summary>Reject this version instead</summary>
        <form onSubmit={reject} noValidate className="reject-form">
          <div className="field">
            <label className="field-label" htmlFor={`reason-${version.id}`}>
              Reason for rejection
            </label>
            <input
              id={`reason-${version.id}`}
              name="reason"
              className="input"
              maxLength={1000}
              autoComplete="off"
              value={reason}
              aria-invalid={reasonError ? true : undefined}
              onChange={(event) => {
                setReason(event.target.value);
                setReasonError("");
              }}
              placeholder="e.g. Capture is a cookie banner, not the policy…"
            />
          </div>
          <ErrorNotice message={reasonError || errors[rejectKey]} />
          <button type="submit" className="btn btn-destructive" disabled={busyKey === rejectKey}>
            Reject {name}
          </button>
        </form>
      </details>
    </article>
  );
}

function ReviewSkeleton() {
  return (
    <Loading label="Loading the review queue…">
      <div className="operate">
        <div className="operate-main">
          <div className="sheet version-card">
            <Skeleton width="40%" />
            <Skeleton width="25%" />
            <Skeleton className="skeleton-block" />
            <Skeleton className="skeleton-block" />
          </div>
        </div>
        <div className="operate-side">
          <Skeleton className="skeleton-block" />
        </div>
      </div>
    </Loading>
  );
}

function prettyReport(report: string) {
  try {
    return JSON.stringify(JSON.parse(report), null, 2);
  } catch {
    return report;
  }
}

export default function ReviewPage() {
  const notify = useToast();
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || "");
  const [draft, setDraft] = useState("");
  const [data, setData] = useState<ReviewData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState(0);
  const [correcting, setCorrecting] = useState<number | null>(null);
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [name, setName] = useState(""),
    [urls, setUrls] = useState(""),
    [snapshotService, setSnapshotService] = useState(""),
    [sourceUrl, setSourceUrl] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [fileError, setFileError] = useState(""),
    [snapshotKey, setSnapshotKey] = useState(0);
  const clauseEls = useRef(new Map<number, HTMLElement>());
  const generation = useRef(0);
  const focusAfter = useRef<{ clauseId: number; index: number; versionId: number } | null>(null);
  const tokenRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async (current: string) => {
    const gen = ++generation.current;
    setLoading(true);
    try {
      const [me, queue, services, concepts] = await Promise.all([
        api.me(current),
        api.queue(current),
        api.operatorServices(current),
        api.concepts(current),
      ]);
      if (gen !== generation.current) return;
      startTransition(() => {
        setData({ me, queue, services, concepts: concepts.filter((c) => !c.deprecated) });
        setHidden(new Set());
        setLoadError("");
      });
    } catch (err) {
      if (gen === generation.current) setLoadError(errorMessage(err));
    } finally {
      if (gen === generation.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) void refresh(token);
    else {
      generation.current++;
      setData(null);
      setLoading(false);
    }
  }, [token, refresh]);

  const run: Run = async (key, action, success, failure) => {
    setBusyKey(key);
    setErrors((current) => ({ ...current, [key]: "" }));
    let ok = false;
    try {
      const result = await action();
      notify(success(result));
      ok = true;
    } catch (err) {
      setErrors((current) => ({ ...current, [key]: failure(errorMessage(err)) }));
    }
    await refresh(token);
    setBusyKey(null);
    return ok;
  };

  // Clauses in queue order: grouped under their version, then any without a version card.
  const queue = data?.queue;
  const versionIds = new Set(queue?.inReview.map((v) => v.id));
  const visible = (queue?.lowConfidence ?? []).filter((c) => !hidden.has(c.id));
  const flat = [
    ...(queue?.inReview ?? []).flatMap((v) => visible.filter((c) => c.versionId === v.id)),
    ...visible.filter((c) => !versionIds.has(c.versionId)),
  ];
  const index = Math.min(selected, Math.max(0, flat.length - 1));

  // After a clause leaves the queue, keep the keyboard flow going: the next clause, or the
  // version's Publish button once it is ready.
  useEffect(() => {
    const target = focusAfter.current;
    if (!target || !data || flat.some((c) => c.id === target.clauseId)) return;
    focusAfter.current = null;
    const sameVersion = flat.some((c) => c.versionId === target.versionId);
    const publish = document.getElementById(`publish-${target.versionId}`);
    if (!sameVersion && publish) publish.focus();
    else if (flat.length) clauseEls.current.get(flat[Math.min(target.index, flat.length - 1)].id)?.focus();
    else document.getElementById("queue-title")?.focus();
  });

  function decide(clause: ReviewClause, action: "approve" | "reject" | "correct", concepts?: string[]) {
    const verb = { approve: "Approved", reject: "Rejected", correct: "Corrected" }[action];
    const present = { approve: "approved", reject: "rejected", correct: "corrected" }[action];
    focusAfter.current = { clauseId: clause.id, index: flat.indexOf(clause), versionId: clause.versionId };
    startTransition(() => setHidden((current) => new Set(current).add(clause.id)));
    if (action === "correct") setCorrecting(null);
    void run(
      `clause-${clause.id}`,
      () => api.clauseAction(token, clause.id, action, concepts),
      () => `${verb} ${clause.clauseId}`,
      (detail) => `${clause.clauseId} could not be ${present} (${detail}). It is back in the queue; try again.`,
    ).then((ok) => {
      if (!ok) clauseEls.current.get(clause.id)?.focus();
    });
  }

  function onQueueKey(event: KeyboardEvent<HTMLElement>) {
    if (isEditableTarget(event.target) || !(event.target as Element).closest(".flagged")) return;
    const command = queueCommand(event);
    if (!command || !flat.length) return;
    event.preventDefault();
    if (command === "next" || command === "previous") {
      const next = moveIndex(index, command === "next" ? 1 : -1, flat.length);
      setSelected(next);
      clauseEls.current.get(flat[next].id)?.focus();
      return;
    }
    const clause = flat[index];
    if (busyKey) return;
    if (command === "correct") setCorrecting(clause.id);
    else decide(clause, command);
  }

  function signIn(event: FormEvent) {
    event.preventDefault();
    const value = draft.trim();
    if (!value) {
      setLoadError("Paste your operator token to sign in.");
      tokenRef.current?.focus();
      return;
    }
    localStorage.setItem(TOKEN_KEY, value);
    setLoadError("");
    setToken(value);
    setDraft("");
  }
  function signOut() {
    localStorage.removeItem(TOKEN_KEY);
    setToken("");
    setErrors({});
    setLoadError("");
  }

  const signedIn = Boolean(token && data);
  const renderClause = (clause: ReviewClause) => {
    const i = flat.indexOf(clause);
    const key = `clause-${clause.id}`;
    return (
      <ViewTransition key={clause.id} exit="item-exit" update="item-move" default="none">
        <li>
          <FlaggedClause
            clause={clause}
            selected={i === index}
            correcting={correcting === clause.id}
            concepts={data?.concepts ?? []}
            busy={busyKey === key}
            error={errors[key]}
            register={(el) => {
              if (el) clauseEls.current.set(clause.id, el);
              else clauseEls.current.delete(clause.id);
            }}
            onSelect={() => setSelected(i)}
            onApprove={() => decide(clause, "approve")}
            onReject={() => decide(clause, "reject")}
            onCorrectToggle={(open) => {
              setCorrecting(open ? clause.id : null);
              if (!open) requestAnimationFrame(() => clauseEls.current.get(clause.id)?.focus());
            }}
            onCorrectSave={(ids) => decide(clause, "correct", ids)}
          />
        </li>
      </ViewTransition>
    );
  };

  return (
    <Page title="Review">
      <header className="page-head review-head">
        <h1>Review queue</h1>
        {signedIn && data && (
          <p className="operator">
            Signed in as <strong>{data.me.name}</strong>
            <button type="button" className="btn btn-secondary btn-small" onClick={signOut}>
              Sign out
            </button>
          </p>
        )}
      </header>

      {!token || (!data && loadError) ? (
        <form className="sheet sign-in" onSubmit={signIn} noValidate>
          <h2>Sign in as an operator</h2>
          <p className="muted">
            Operators review uncertain clauses, publish versions and manage tracked apps. Ask the tracker
            admin for a token if you do not have one.
          </p>
          <div className="field">
            <label className="field-label" htmlFor="token">
              Operator token
            </label>
            <input
              ref={tokenRef}
              id="token"
              name="token"
              type="password"
              className="input"
              autoComplete="off"
              spellCheck={false}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="ct_…"
            />
          </div>
          <ErrorNotice
            message={
              loadError &&
              (token
                ? `That token was not accepted (${loadError}). Check it and sign in again.`
                : loadError)
            }
          />
          <button type="submit" className="btn btn-primary">
            Sign in
          </button>
        </form>
      ) : !data ? (
        <ReviewSkeleton />
      ) : (
        <div className="operate" aria-busy={loading || undefined}>
          <div className="operate-main">
            <section className="queue" aria-labelledby="queue-title" onKeyDown={onQueueKey}>
              <div className="queue-head">
                <h2 id="queue-title" tabIndex={-1}>
                  Versions in review
                </h2>
                {flat.length > 0 && <ShortcutHints />}
              </div>
              <ErrorNotice
                message={loadError && `The queue could not refresh (${loadError}). Reload the page to try again.`}
              />
              {data.queue.inReview.length === 0 && flat.length === 0 ? (
                <p className="empty">
                  Nothing to review. New captures with low-confidence clauses appear here after the clause
                  pipeline runs.
                </p>
              ) : (
                <div className="version-list">
                  {data.queue.inReview.map((version) => {
                    const clauses = flat.filter((c) => c.versionId === version.id);
                    return (
                      <ViewTransition key={version.id} exit="item-exit" update="item-move" default="none">
                        <VersionCard
                          version={version}
                          hiddenCount={
                            data.queue.lowConfidence.filter(
                              (c) => c.versionId === version.id && hidden.has(c.id),
                            ).length
                          }
                          run={run}
                          token={token}
                          busyKey={busyKey}
                          errors={errors}
                        >
                          {clauses.length > 0 && (
                            <ul className="flagged-list" aria-label={`Flagged clauses in ${version.serviceName} version ${version.versionNo}`}>
                              {clauses.map(renderClause)}
                            </ul>
                          )}
                        </VersionCard>
                      </ViewTransition>
                    );
                  })}
                  {flat.some((c) => !versionIds.has(c.versionId)) && (
                    <div className="sheet version-card">
                      <h3>Other flagged clauses</h3>
                      <ul className="flagged-list">
                        {flat.filter((c) => !versionIds.has(c.versionId)).map(renderClause)}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section aria-labelledby="pending-title" className="operate-section">
              <h2 id="pending-title">Anchor pending</h2>
              {data.queue.anchorPending.length === 0 ? (
                <p className="empty">Every published version is anchored or on its way.</p>
              ) : (
                <ul className="stack">
                  {data.queue.anchorPending.map((version) => {
                    const key = `anchor-${version.id}`;
                    const label = `${version.serviceName} version ${version.versionNo}`;
                    return (
                      <li className="sheet row-card" key={version.id}>
                        <div>
                          <h3>{label}</h3>
                          <ErrorNotice
                            message={
                              version.anchorError
                                ? `Last attempt failed: ${version.anchorError}`
                                : undefined
                            }
                          />
                          {!version.anchorError && <p className="muted">Waiting for the anchoring worker.</p>}
                          <ErrorNotice message={errors[key]} />
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busyKey === key}
                          onClick={() =>
                            void run(
                              key,
                              () => api.versionAction(token, version.id, "retry-anchor"),
                              () => `Retrying the anchor for ${label}`,
                              (detail) => `The retry could not start (${detail}). Try again in a minute.`,
                            )
                          }
                        >
                          {busyKey === key && <Spinner />}
                          Retry anchoring
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby="rejected-title" className="operate-section">
              <h2 id="rejected-title">Rejected versions</h2>
              {data.queue.rejected.length === 0 ? (
                <p className="empty">No rejected versions.</p>
              ) : (
                <ul className="stack">
                  {data.queue.rejected.map((version) => (
                    <li className="sheet rejected" key={version.id}>
                      <h3>
                        {version.serviceName} version {version.versionNo}
                      </h3>
                      <p>
                        <span className="muted">Reason: </span>
                        {version.rejectionReason || "No reason recorded."}
                      </p>
                      {version.lastRun && (
                        <details>
                          <summary>
                            Last run report (attempt {version.lastRun.attempt}, {version.lastRun.outcome})
                          </summary>
                          <pre>{prettyReport(version.lastRun.report)}</pre>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="operate-side">
            <section aria-labelledby="services-title" className="operate-section">
              <h2 id="services-title">Tracked services</h2>
              <ul className="service-rows">
                {data.services.tracked.map((service) => {
                  const crawlKey = `crawl-${service.slug}`,
                    removeKey = `remove-${service.slug}`;
                  return (
                    <li className="service-row" key={service.slug}>
                      <div className="service-row-text">
                        <h3 translate="no">{service.name}</h3>
                        <p className="muted small">
                          {service.active ? "Tracking" : "Removed"}, {plural(service.policyUrls.length, "policy URL")}
                        </p>
                      </div>
                      {service.active && (
                        <div className="service-row-actions">
                          {confirmRemove === service.slug ? (
                            <>
                              <button
                                type="button"
                                className="btn btn-destructive btn-small"
                                disabled={busyKey === removeKey}
                                onClick={() => {
                                  setConfirmRemove(null);
                                  void run(
                                    removeKey,
                                    () => api.removeService(token, service.slug),
                                    () => `Stopped tracking ${service.name}`,
                                    (detail) => `${service.name} could not be removed (${detail}). Try again.`,
                                  );
                                }}
                              >
                                Stop tracking {service.name}
                              </button>
                              <button type="button" className="btn-text" onClick={() => setConfirmRemove(null)}>
                                Keep it
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary btn-small"
                                disabled={busyKey === crawlKey}
                                onClick={() =>
                                  void run(
                                    crawlKey,
                                    () => api.crawl(token, service.slug),
                                    () => `Re-crawl of ${service.name} queued`,
                                    (detail) => `The re-crawl could not start (${detail}). Try again.`,
                                  )
                                }
                              >
                                Re-crawl now
                              </button>
                              <button
                                type="button"
                                className="btn btn-destructive btn-small"
                                onClick={() => setConfirmRemove(service.slug)}
                              >
                                Remove
                              </button>
                            </>
                          )}
                        </div>
                      )}
                      <ErrorNotice message={errors[crawlKey] || errors[removeKey]} />
                    </li>
                  );
                })}
              </ul>
            </section>

            <section aria-labelledby="add-title" className="sheet operate-form">
              <h2 id="add-title">Add a service</h2>
              <form
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!name.trim()) {
                    setErrors((current) => ({ ...current, add: "Choose a service from the agreed list or type its name." }));
                    return;
                  }
                  void run(
                    "add",
                    () =>
                      api.addService(
                        token,
                        name.trim(),
                        urls
                          .split("\n")
                          .map((url) => url.trim())
                          .filter(Boolean),
                      ),
                    (added) => `Added ${added.name}`,
                    (detail) => `${detail}. Only services on the agreed list, with URLs on their own domain, can be added.`,
                  ).then((ok) => {
                    if (ok) {
                      setName("");
                      setUrls("");
                    }
                  });
                }}
              >
                <div className="field">
                  <label className="field-label" htmlFor="agreed">
                    Agreed list
                  </label>
                  <select
                    id="agreed"
                    name="agreed"
                    className="input"
                    value={data.services.agreed.some((s) => s.slug === name) ? name : ""}
                    onChange={(event) => setName(event.target.value)}
                  >
                    <option value="">Choose a service, or type one below</option>
                    {data.services.agreed.map((service) => (
                      <option value={service.slug} key={service.slug}>
                        {service.name}
                        {service.tracked ? " (tracked)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="service-name">
                    Service name
                  </label>
                  <input
                    id="service-name"
                    name="service"
                    className="input"
                    autoComplete="off"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="policy-urls">
                    Policy URLs <span className="optional">(optional, one per line)</span>
                  </label>
                  <textarea
                    id="policy-urls"
                    name="policyUrls"
                    className="input"
                    rows={3}
                    autoComplete="off"
                    spellCheck={false}
                    value={urls}
                    onChange={(event) => setUrls(event.target.value)}
                    placeholder="https://example.com/privacy…"
                  />
                </div>
                <ErrorNotice message={errors.add} />
                <button type="submit" className="btn btn-secondary" disabled={busyKey === "add"}>
                  {busyKey === "add" && <Spinner />}
                  Add service
                </button>
              </form>
            </section>

            <section aria-labelledby="snapshot-title" className="sheet operate-form">
              <h2 id="snapshot-title">Upload a snapshot</h2>
              <p className="muted small">For sites that block the crawler: upload the policy as you saved it.</p>
              <form
                noValidate
                key={snapshotKey}
                onSubmit={(event) => {
                  event.preventDefault();
                  const problem = !snapshotService
                    ? "Choose the service this snapshot belongs to."
                    : !/^https?:\/\/\S+$/i.test(sourceUrl.trim())
                      ? "Enter the page address the snapshot came from, starting with https://."
                      : !file
                        ? "Choose or drop the saved .txt or .html file."
                        : "";
                  if (problem) {
                    setErrors((current) => ({ ...current, snapshot: problem }));
                    return;
                  }
                  const label = data.services.tracked.find((s) => s.slug === snapshotService)?.name ?? snapshotService;
                  void run(
                    "snapshot",
                    () => api.snapshot(token, snapshotService, sourceUrl.trim(), file as File),
                    (created) =>
                      created.created
                        ? `Uploaded the snapshot as ${label} version ${created.versionNo}`
                        : `The snapshot matches the latest ${label} version, so no new version was created`,
                    (detail) => `The snapshot could not be uploaded (${detail}). Check the file and URL, then try again.`,
                  ).then((ok) => {
                    if (ok) {
                      setFile(null);
                      setSourceUrl("");
                      setSnapshotKey((k) => k + 1);
                    }
                  });
                }}
              >
                <div className="field">
                  <label className="field-label" htmlFor="snapshot-service">
                    Service
                  </label>
                  <select
                    id="snapshot-service"
                    name="snapshotService"
                    className="input"
                    value={snapshotService}
                    onChange={(event) => setSnapshotService(event.target.value)}
                  >
                    <option value="">Choose a service</option>
                    {data.services.tracked
                      .filter((s) => s.active)
                      .map((service) => (
                        <option key={service.slug} value={service.slug}>
                          {service.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="source-url">
                    Source URL
                  </label>
                  <input
                    id="source-url"
                    name="sourceUrl"
                    type="url"
                    inputMode="url"
                    className="input"
                    autoComplete="off"
                    spellCheck={false}
                    value={sourceUrl}
                    onChange={(event) => setSourceUrl(event.target.value)}
                    placeholder="https://example.com/privacy…"
                  />
                </div>
                <DropZone
                  name="snapshot"
                  label="Snapshot file"
                  file={file}
                  invalid={Boolean(fileError)}
                  onFile={(picked, problem) => {
                    setFile(picked);
                    setFileError(problem ?? "");
                  }}
                />
                <ErrorNotice message={fileError || errors.snapshot} />
                <button type="submit" className="btn btn-secondary" disabled={busyKey === "snapshot"}>
                  {busyKey === "snapshot" && <Spinner />}
                  Upload snapshot
                </button>
              </form>
            </section>
          </div>
        </div>
      )}
    </Page>
  );
}
