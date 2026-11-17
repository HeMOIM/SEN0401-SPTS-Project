import { useState } from "react";
import {
  api,
  type Concept,
  type ReviewClause,
  type ReviewVersion,
} from "../lib/api";
import { errorMessage } from "../lib/helpers";
import { Chips, ErrorNotice, Loading, useLoad } from "../components";
type RunAction = (action: () => Promise<unknown>) => Promise<void>;
function ClauseReview({
  clause,
  concepts,
  run,
  busy,
  token,
}: {
  token: string;
  clause: ReviewClause;
  concepts: Concept[];
  run: RunAction;
  busy: boolean;
}) {
  const [correcting, setCorrecting] = useState(false),
    [selected, setSelected] = useState(clause.concepts.map((c) => c.id));
  const groups = [...new Set(concepts.map((c) => c.kindLabel))];
  return (
    <article className="card">
      <h3>
        {clause.serviceName} · {clause.clauseId}
      </h3>
      <p>{clause.text}</p>
      <p className="muted">
        Confidence: {(clause.confidence * 100).toFixed(1)}%
      </p>
      <Chips items={clause.concepts} />
      <div className="actions">
        <button
          disabled={busy}
          onClick={() =>
            void run(() => api.clauseAction(token, clause.id, "approve"))
          }
        >
          Approve
        </button>
        <button
          className="secondary"
          disabled={busy}
          onClick={() =>
            void run(() => api.clauseAction(token, clause.id, "reject"))
          }
        >
          Reject
        </button>
        <button
          className="secondary"
          disabled={busy}
          aria-expanded={correcting}
          onClick={() => setCorrecting(!correcting)}
        >
          Correct
        </button>
      </div>
      {correcting && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() =>
              api.clauseAction(token, clause.id, "correct", selected),
            );
          }}
        >
          <label>
            Correct concepts (select 1–8)
            <select
              multiple
              size={10}
              value={selected}
              onChange={(e) =>
                setSelected(
                  Array.from(
                    e.target.selectedOptions,
                    (option) => option.value,
                  ),
                )
              }
            >
              {groups.map((group) => (
                <optgroup key={group} label={group}>
                  {concepts
                    .filter((c) => c.kindLabel === group)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          <p className="muted">
            Use Ctrl / Command to select multiple concepts on desktop.
          </p>
          <button
            disabled={busy || selected.length === 0 || selected.length > 8}
          >
            Save correction
          </button>
        </form>
      )}
    </article>
  );
}
function VersionReview({
  version,
  run,
  token,
  busy,
}: {
  version: ReviewVersion;
  run: RunAction;
  token: string;
  busy: boolean;
}) {
  const [reason, setReason] = useState("");
  return (
    <article className="card">
      <h3>
        {version.serviceName} · Version {version.versionNo}
      </h3>
      <p>{version.pendingClauses} pending clauses</p>
      <button
        disabled={busy || version.pendingClauses > 0}
        onClick={() =>
          void run(() => api.versionAction(token, version.id, "publish"))
        }
      >
        Publish
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(() =>
            api.versionAction(token, version.id, "reject", reason),
          );
        }}
      >
        <label>
          Reason for rejection
          <input
            value={reason}
            maxLength={1000}
            onChange={(e) => setReason(e.target.value)}
            required
          />
        </label>
        <button disabled={busy || !reason.trim()} className="secondary">
          Reject version
        </button>
      </form>
    </article>
  );
}
export default function ReviewPage() {
  const [token, setToken] = useState(
      () => localStorage.getItem("clausetrail-token") || "",
    ),
    [draft, setDraft] = useState(token),
    [revision, setRevision] = useState(0);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const state = useLoad(
    async () =>
      token
        ? {
            me: await api.me(token),
            queue: await api.queue(token),
            services: await api.operatorServices(token),
            concepts: (await api.concepts(token)).filter((c) => !c.deprecated),
          }
        : null,
    [token, revision],
  );
  const [name, setName] = useState(""),
    [urls, setUrls] = useState(""),
    [snapshotService, setSnapshotService] = useState(""),
    [sourceUrl, setSourceUrl] = useState(""),
    [file, setFile] = useState<File | null>(null);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      setMessage("Action completed.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRevision((value) => value + 1);
      setBusy(false);
    }
  }
  return (
    <>
      <header className="page-intro">
        <p className="eyebrow">Tracker operator</p>
        <h1>Review & manage.</h1>
        <p>Review uncertain clauses and keep the tracked record up to date.</p>
      </header>
      <section className="card">
        <h2>Operator access</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            localStorage.setItem("clausetrail-token", draft.trim());
            setToken(draft.trim());
            setRevision((v) => v + 1);
            setError("");
          }}
        >
          <label>
            Operator token
            <input
              type="password"
              autoComplete="off"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              required
            />
          </label>
          <div className="actions">
            <button>Sign in</button>
            {token && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  localStorage.removeItem("clausetrail-token");
                  setToken("");
                  setDraft("");
                  setError("");
                  setMessage("");
                }}
              >
                Sign out
              </button>
            )}
          </div>
        </form>
        {state.data && (
          <p>
            Signed in as <strong>{state.data.me.name}</strong>
          </p>
        )}
      </section>
      <ErrorNotice message={error || state.error} />
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {token && state.loading && <Loading />}
      {state.data && (
        <div aria-busy={busy}>
          <section>
            <h2>Low-confidence clauses</h2>
            <div className="stack">
              {state.data.queue.lowConfidence.map((clause) => (
                <ClauseReview
                  key={clause.id}
                  clause={clause}
                  token={token}
                  concepts={state.data!.concepts}
                  run={run}
                  busy={busy}
                />
              ))}
            </div>
            {!state.data.queue.lowConfidence.length && (
              <p className="muted">No clauses need review.</p>
            )}
          </section>
          <section>
            <h2>Versions in review</h2>
            <div className="stack">
              {state.data.queue.inReview.map((version) => (
                <VersionReview
                  key={version.id}
                  version={version}
                  token={token}
                  run={run}
                  busy={busy}
                />
              ))}
            </div>
            {!state.data.queue.inReview.length && (
              <p className="muted">No versions awaiting review.</p>
            )}
          </section>
          <section>
            <h2>Rejected versions</h2>
            <div className="stack">
              {state.data.queue.rejected.map((version) => (
                <article className="card" key={version.id}>
                  <h3>
                    {version.serviceName} · Version {version.versionNo}
                  </h3>
                  <p>{version.rejectionReason || "No reason provided."}</p>
                  {version.lastRun && (
                    <details>
                      <summary>Last-run report</summary>
                      <pre>{version.lastRun.report}</pre>
                    </details>
                  )}
                </article>
              ))}
            </div>
            {!state.data.queue.rejected.length && (
              <p className="muted">No rejected versions.</p>
            )}
          </section>
          <section>
            <h2>Anchor pending</h2>
            <div className="stack">
              {state.data.queue.anchorPending.map((version) => (
                <article className="card" key={version.id}>
                  <h3>
                    {version.serviceName} · Version {version.versionNo}
                  </h3>
                  <p>{version.anchorError || "Waiting for an anchor."}</p>
                  <button
                    disabled={busy}
                    onClick={() =>
                      void run(() =>
                        api.versionAction(token, version.id, "retry-anchor"),
                      )
                    }
                  >
                    Retry anchoring
                  </button>
                </article>
              ))}
            </div>
            {!state.data.queue.anchorPending.length && (
              <p className="muted">No pending anchors.</p>
            )}
          </section>
          <section>
            <h2>Services</h2>
            <ul className="plain-list">
              {state.data.services.tracked.map((service) => (
                <li className="card recent-row" key={service.slug}>
                  <div>
                    <h3>{service.name}</h3>
                    <p className="muted">
                      {service.active ? "Tracking" : "Removed"}
                    </p>
                  </div>
                  <div className="actions">
                    <button
                      disabled={busy || !service.active}
                      onClick={() =>
                        void run(() => api.crawl(token, service.slug))
                      }
                    >
                      Re-crawl now
                    </button>
                    <button
                      className="secondary"
                      disabled={busy || !service.active}
                      onClick={() =>
                        void run(() => api.removeService(token, service.slug))
                      }
                    >
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <section className="card">
            <h2>Add service</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(() =>
                  api.addService(
                    token,
                    name.trim(),
                    urls
                      .split("\n")
                      .map((url) => url.trim())
                      .filter(Boolean),
                  ),
                );
              }}
            >
              <label>
                Choose from the agreed list
                <select
                  value={
                    state.data.services.agreed.some((s) => s.slug === name)
                      ? name
                      : ""
                  }
                  onChange={(e) => setName(e.target.value)}
                >
                  <option value="">Select a service or type below</option>
                  {state.data.services.agreed.map((service) => (
                    <option value={service.slug} key={service.slug}>
                      {service.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Service name
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Policy URLs (optional, one per line)
                <textarea
                  value={urls}
                  onChange={(e) => setUrls(e.target.value)}
                />
              </label>
              <button disabled={busy || !name.trim()}>Add service</button>
            </form>
          </section>
          <section className="card">
            <h2>Snapshot upload</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (file)
                  void run(() =>
                    api.snapshot(token, snapshotService, sourceUrl, file),
                  );
              }}
            >
              <label>
                Service
                <select
                  required
                  value={snapshotService}
                  onChange={(e) => setSnapshotService(e.target.value)}
                >
                  <option value="">Choose a service</option>
                  {state.data.services.tracked
                    .filter((s) => s.active)
                    .map((service) => (
                      <option key={service.slug} value={service.slug}>
                        {service.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Source URL
                <input
                  type="url"
                  required
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                />
              </label>
              <label>
                Snapshot file
                <input
                  type="file"
                  accept=".txt,.html"
                  required
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>
              <button disabled={busy || !file || !snapshotService}>
                Upload snapshot
              </button>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
