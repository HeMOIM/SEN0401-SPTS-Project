import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
  ViewTransition,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Button as AriaButton, ComboBox, Input, Label, ListBox, ListBoxItem, Popover, Text } from "react-aria-components";
import {
  api,
  type Concept,
  type OperatorServices,
  type Queue,
  type ReviewClause,
  type ReviewVersion,
  type TrackedService,
} from "../lib/api";
import { documentName, errorMessage, formatDate, plural, shortUrl } from "../lib/helpers";
import { isEditableTarget, moveIndex, queueCommand } from "../lib/keyboard";
import { Button } from "../components/ui/Button";
import { TextArea, TextField } from "../components/ui/TextField";
import { Select } from "../components/ui/Select";
import { FileDrop } from "../components/ui/DropZone";
import { ConfirmDialog, FormDialog } from "../components/ui/Dialog";
import { Disclosure, TextBar, TwoSegmentProgress } from "../components/ui/Overlay";
import { ConceptPicker } from "../components/ui/ConceptPicker";
import { useToast } from "../components/ui/Toast";
import { ErrorLine, ErrorMark } from "../components/ui/Marks";
import { Check, Chevron } from "../components/ui/icons";
import { useTitle } from "../components/ui/load";
import { LiveCrawl, RecentChecks, useCrawlFollow } from "../components/review/Crawl";
import { DemoPanel } from "../components/review/DemoPanel";
import { CopyButton } from "../components/ui/Copy";
import { lastCheckLine, runFingerprint } from "../lib/crawl";
import { DEMO_TOKEN, isDemo, tokenKey } from "../lib/demo";

const TOKEN_KEY = tokenKey(isDemo);

interface ReviewData {
  me: { id: number; name: string; role: string };
  queue: Queue;
  services: OperatorServices;
  concepts: Concept[];
}

type Run = <T>(
  key: string,
  action: () => Promise<T>,
  /** The toast after it worked (null when the page itself shows the result). */
  success: (result: T) => string | null,
  failure: (detail: string) => string,
) => Promise<boolean>;

/** "Low confidence (52%)": the word first, the number after it. */
function confidenceWords(confidence: number): string {
  const pct = Math.round(confidence * 100);
  return `${pct < 40 ? "Very low" : pct < 60 ? "Low" : "Moderate"} confidence (${pct}%)`;
}

function prettyReport(report: string) {
  try {
    return JSON.stringify(JSON.parse(report), null, 2);
  } catch {
    return report;
  }
}

const versionName = (v: Pick<ReviewVersion, "serviceName" | "versionNo">) => `${v.serviceName} version ${v.versionNo}`;

/** One section heading with its count: "Clauses to check 2". */
function SectionTitle({ id, title, count }: { id: string; title: string; count: number }) {
  return (
    <h2 className="rvw-h2" id={id} tabIndex={-1}>
      {title} <span className="rvw-count">{count}</span>
    </h2>
  );
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="rvw-kbd" aria-hidden="true">
      {children}
    </kbd>
  );
}

/* ------------------------------------------------------------------ clause queue */

function ClauseRow({
  clause,
  version,
  selected,
  picking,
  concepts,
  busy,
  error,
  register,
  onSelect,
  onDecide,
  onPicking,
}: {
  clause: ReviewClause;
  version?: ReviewVersion;
  selected: boolean;
  picking: boolean;
  concepts: Concept[];
  busy: boolean;
  error?: string;
  register: (el: HTMLElement | null) => void;
  onSelect: () => void;
  onDecide: (action: "approve" | "reject" | "correct", concepts?: string[]) => void;
  onPicking: (open: boolean) => void;
}) {
  const labelId = `rvw-clause-${clause.id}`;
  const proposed = clause.concepts.map((c) => c.label);
  return (
    <li
      ref={register}
      className="rvw-clause"
      tabIndex={selected ? 0 : -1}
      data-selected={selected || undefined}
      aria-labelledby={labelId}
      aria-describedby="rvw-keys-said"
      aria-current={selected || undefined}
      aria-busy={busy || undefined}
      onFocus={(event) => event.target === event.currentTarget && onSelect()}
      onPointerDown={onSelect}
    >
      <p className="rvw-clause-meta" id={labelId}>
        <span className="rvw-clause-app">{clause.serviceName}</span>
        {version && (
          <>
            <span aria-hidden="true">·</span>
            <time dateTime={version.capturedAt}>{formatDate(version.capturedAt)}</time>
          </>
        )}
        <span aria-hidden="true">·</span>
        <span className="rvw-mono">v{clause.versionNo}</span>
        <span aria-hidden="true">·</span>
        <code className="rvw-mono" translate="no">
          <span className="sr-only">clause </span>
          {clause.clauseId}
        </code>
      </p>
      <p className="rvw-clause-text">{clause.text}</p>
      <p className="rvw-clause-facts">
        <span>
          <span className="rvw-fact-label">Proposed concepts: </span>
          {proposed.length ? proposed.join(", ") : "none"}
        </span>
        <span>{confidenceWords(clause.confidence)}</span>
      </p>
      <div className="rvw-actions">
        <Button variant="secondary" isDisabled={busy} aria-keyshortcuts="A" onPress={() => onDecide("approve")}>
          Approve <Kbd>A</Kbd>
        </Button>
        <Button variant="secondary" isDisabled={busy} aria-keyshortcuts="R" onPress={() => onDecide("reject")}>
          Reject <Kbd>R</Kbd>
        </Button>
        <ConceptPicker
          isOpen={picking}
          onOpenChange={onPicking}
          concepts={concepts}
          initial={clause.concepts.map((c) => c.id)}
          title={`Concepts for ${clause.clauseId}`}
          onSave={(ids) => onDecide("correct", ids)}
          trigger={
            <Button variant="secondary" isDisabled={busy} aria-keyshortcuts="C">
              Correct <Kbd>C</Kbd>
            </Button>
          }
        />
      </div>
      <ErrorLine message={error} />
    </li>
  );
}

/* ------------------------------------------------------------------ versions */

function VersionRow({
  version,
  pending,
  run,
  token,
  busyKey,
  errors,
}: {
  version: ReviewVersion;
  pending: number;
  run: Run;
  token: string;
  busyKey: string | null;
  errors: Record<string, string>;
}) {
  const name = versionName(version);
  const ready = pending === 0;
  const publishKey = `publish-${version.id}`;
  const rejectKey = `reject-version-${version.id}`;
  const reasonId = `rvw-publish-reason-${version.id}`;
  return (
    <li className="rvw-item rvw-version" data-ready={ready || undefined}>
      <h3 className="rvw-h3">{name}</h3>
      <p className="rvw-meta">
        {documentName(version.sourceUrl)} · captured <time dateTime={version.capturedAt}>{formatDate(version.capturedAt)}</time> ·{" "}
        <span translate="no">{shortUrl(version.sourceUrl)}</span>
      </p>
      <TwoSegmentProgress decided={version.clauseCount - pending} total={version.clauseCount} label={`Decisions for ${name}`} />
      {ready && (
        <p className="rvw-ready">
          <Check size={20} />
          Ready to publish
        </p>
      )}
      <div className="rvw-actions">
        <Button
          id={`publish-${version.id}`}
          variant="primary"
          isDisabled={!ready}
          aria-describedby={ready ? undefined : reasonId}
          isLoading={busyKey === publishKey}
          loadingLabel="Publishing…"
          onPress={() =>
            void run(
              publishKey,
              () => api.versionAction(token, version.id, "publish"),
              () => `Published ${name}`,
              (detail) => `${name} could not be published (${detail}). Reload the queue and try again.`,
            )
          }
        >
          Publish {name}
        </Button>
        <FormDialog
          title={`Reject ${name}?`}
          fieldLabel="Reason"
          submitLabel={`Reject ${name}`}
          onSubmit={(reason) =>
            void run(
              rejectKey,
              () => api.versionAction(token, version.id, "reject", reason),
              () => `Rejected ${name}`,
              (detail) => `${name} could not be rejected (${detail}). Reload the queue and try again.`,
            )
          }
          trigger={
            <Button variant="secondary" isLoading={busyKey === rejectKey} loadingLabel="Rejecting…">
              Reject version
            </Button>
          }
        >
          <p>It stays unpublished. The reason is kept with the version for the tracker.</p>
        </FormDialog>
      </div>
      {!ready && (
        <p className="rvw-reason" id={reasonId}>
          Publishing opens when every clause has a decision.
        </p>
      )}
      <ErrorLine message={errors[publishKey] || errors[rejectKey]} />
    </li>
  );
}

/* ------------------------------------------------------------------ tracked apps */

function TrackedRow({
  service,
  run,
  token,
  busyKey,
  errors,
  onChange,
}: {
  service: TrackedService;
  run: Run;
  token: string;
  busyKey: string | null;
  errors: Record<string, string>;
  /** A followed re-crawl finished or a version it captured moved on: reload the page's data. */
  onChange: () => void;
}) {
  const crawlKey = `crawl-${service.slug}`;
  const removeKey = `remove-${service.slug}`;
  const follow = useCrawlFollow(token, service, onChange);
  const newest = follow.live?.run ?? service.lastCrawl;
  return (
    <li className="rvw-item rvw-app" data-removed={!service.active || undefined}>
      <div className="rvw-app-text">
        <p className="rvw-app-name" translate="no">
          {service.name}
        </p>
        <p className="rvw-meta">
          {service.category} · {plural(service.policyUrls.length, "policy link")}
          {service.active ? "" : " · Removed, not captured"}
        </p>
        <p className="rvw-meta rvw-app-check">
          {lastCheckLine(follow.lastFinished ?? service.lastCrawl, service.policyUrls)}
        </p>
      </div>
      {service.active && (
        <div className="rvw-actions rvw-app-actions">
          <Button
            variant="secondary"
            isLoading={busyKey === crawlKey}
            loadingLabel="Queuing…"
            onPress={() =>
              void run(
                crawlKey,
                async () => {
                  const result = await api.crawl(token, service.slug);
                  follow.start(result.run);
                  return result;
                },
                // the live status under the row says it (a toast would say it twice)
                () => null,
                (detail) => `The re-crawl of ${service.name} could not start (${detail}). Try again.`,
              )
            }
          >
            Re-crawl<span className="sr-only"> {service.name}</span>
          </Button>
          <ConfirmDialog
            title={`Stop tracking ${service.name}?`}
            confirmLabel={`Stop tracking ${service.name}`}
            onConfirm={() =>
              void run(
                removeKey,
                () => api.removeService(token, service.slug),
                () => `Stopped tracking ${service.name}`,
                (detail) => `${service.name} could not be removed (${detail}). Try again.`,
              )
            }
            trigger={
              <Button variant="secondary" isLoading={busyKey === removeKey} loadingLabel="Removing…">
                Remove<span className="sr-only"> {service.name}</span>
              </Button>
            }
          >
            <p>
              {service.name} leaves the app list and is no longer captured. Versions already stored are kept.
            </p>
          </ConfirmDialog>
        </div>
      )}
      <LiveCrawl follow={follow.live} urls={service.policyUrls} />
      <RecentChecks token={token} service={service} stamp={newest ? runFingerprint(newest) : ""} />
      <ErrorLine className="rvw-app-error" message={errors[crawlKey] || errors[removeKey]} />
    </li>
  );
}

function AddApp({ data, run, token, error }: { data: ReviewData; run: Run; token: string; error?: string }) {
  const [name, setName] = useState("");
  const [urls, setUrls] = useState("");
  const [missing, setMissing] = useState("");
  return (
    <form
      className="rvw-form"
      noValidate
      aria-labelledby="rvw-add-title"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) {
          setMissing("Type the app’s name, or choose it from the agreed list.");
          return;
        }
        setMissing("");
        const policyUrls = urls
          .split("\n")
          .map((url) => url.trim())
          .filter(Boolean);
        void run(
          "add",
          () => api.addService(token, name.trim(), policyUrls),
          (added) => `Added ${added.name}`,
          (detail) => `Not added: ${detail}. Only apps on the agreed list, with links on their own domain, can be added.`,
        ).then((ok) => {
          if (ok) {
            setName("");
            setUrls("");
          }
        });
      }}
    >
      <h3 className="rvw-h3" id="rvw-add-title">
        Add an app
      </h3>
      <ComboBox
        className="ui-field rvw-combo"
        allowsCustomValue
        menuTrigger="focus"
        inputValue={name}
        onInputChange={(value) => {
          setName(value);
          setMissing("");
        }}
        defaultItems={data.services.agreed}
        isInvalid={Boolean(missing || error)}
      >
        <Label className="ui-label">App</Label>
        <div className="ui-combo">
          <Input className="ui-input" placeholder="A name from the agreed list" autoComplete="off" />
          <AriaButton className="ui-combo-button" aria-label="Show the agreed list">
            <Chevron />
          </AriaButton>
        </div>
        <Text slot="description" className="ui-hint">
          Only apps on the agreed list can be added.
        </Text>
        <Popover className="ui-popover ui-select-popover" offset={4} placement="bottom start">
          <ListBox className="ui-listbox" renderEmptyState={() => <p className="ui-listbox-empty">Not on the agreed list.</p>}>
            {(item: OperatorServices["agreed"][number]) => (
              <ListBoxItem id={item.slug} textValue={item.name} className="ui-option">
                <span className="ui-option-label">{item.name}</span>
                {item.tracked && <span className="ui-option-meta">tracked</span>}
              </ListBoxItem>
            )}
          </ListBox>
        </Popover>
      </ComboBox>
      <TextArea
        label="Policy links (optional, one per line)"
        value={urls}
        onChange={setUrls}
        rows={2}
        placeholder="https://example.com/privacy"
        spellCheck="false"
        autoComplete="off"
      />
      <ErrorLine message={missing || error} />
      <div className="rvw-form-actions">
        <Button type="submit" variant="primary">
          Add app
        </Button>
      </div>
    </form>
  );
}

function SnapshotUpload({
  data,
  run,
  token,
  error,
}: {
  data: ReviewData;
  run: Run;
  token: string;
  error?: string;
}) {
  const [slug, setSlug] = useState<string | null>(null);
  const [sourceUrl, setSourceUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState("");
  const [result, setResult] = useState("");
  const [key, setKey] = useState(0);
  const active = data.services.tracked.filter((s) => s.active);
  return (
    <form
      key={key}
      className="rvw-form"
      noValidate
      aria-labelledby="rvw-snapshot-title"
      onSubmit={(event) => {
        event.preventDefault();
        const missing = !slug
          ? "Choose the app this snapshot belongs to."
          : !/^https?:\/\/\S+$/i.test(sourceUrl.trim())
            ? "Enter the address the snapshot came from, starting with https://."
            : !file
              ? "Drop or choose the saved .txt or .html file."
              : "";
        setProblem(missing);
        if (missing || !slug || !file) return;
        const label = active.find((s) => s.slug === slug)?.name ?? slug;
        let words = "";
        void run(
          "snapshot",
          () => api.snapshot(token, slug, sourceUrl.trim(), file),
          (created) =>
            (words = created.created
              ? `Uploaded the snapshot as ${label} version ${created.versionNo}. ${isDemo ? "The demo processes it now; see its page in a moment." : "It waits for processing."}`
              : `The snapshot matches the latest ${label} version, so no new version was created.`),
          (detail) => `The snapshot could not be uploaded (${detail}). Check the file and the address, then try again.`,
        ).then((ok) => {
          if (!ok) return;
          setSlug(null);
          setSourceUrl("");
          setFile(null);
          setKey((k) => k + 1);
          setResult(words);
        });
      }}
    >
      <h3 className="rvw-h3" id="rvw-snapshot-title">
        Upload a snapshot
      </h3>
      <p className="rvw-meta">For sites that block the crawler: the policy page as you saved it.</p>
      <Select
        label="App"
        placeholder="Choose an app"
        options={active.map((s) => ({ id: s.slug, label: s.name }))}
        value={slug}
        onChange={(value) => {
          setSlug(value);
          setResult("");
        }}
      />
      <TextField
        label="Source address"
        type="url"
        inputMode="url"
        value={sourceUrl}
        onChange={(value) => {
          setSourceUrl(value);
          setResult("");
        }}
        placeholder="https://example.com/privacy"
        autoComplete="off"
        spellCheck="false"
      />
      <FileDrop
        label="Snapshot file"
        file={file}
        onFile={(picked) => {
          setFile(picked);
          setResult("");
        }}
      />
      <ErrorLine message={problem || error} />
      <div className="rvw-form-actions">
        <Button type="submit" variant="primary">
          Upload snapshot
        </Button>
      </div>
      <p className="rvw-result" aria-live="polite">
        {result}
      </p>
    </form>
  );
}

/* ------------------------------------------------------------------ page */

export default function ReviewPage() {
  useTitle("Review");
  const notify = useToast();
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || "");
  const [draft, setDraft] = useState("");
  const [data, setData] = useState<ReviewData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState(0);
  const [picking, setPicking] = useState<number | null>(null);
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const [epoch, setEpoch] = useState(0);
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
      const message = success(result);
      if (message) notify(message);
      ok = true;
    } catch (err) {
      setErrors((current) => ({ ...current, [key]: failure(errorMessage(err)) }));
    }
    await refresh(token);
    setBusyKey(null);
    return ok;
  };

  // Clauses in queue order: those of versions in review first (in version order), then the rest.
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
    if (!sameVersion && publish && !publish.hasAttribute("disabled")) publish.focus();
    else if (flat.length) clauseEls.current.get(flat[Math.min(target.index, flat.length - 1)].id)?.focus();
    else document.getElementById("rvw-clauses-title")?.focus();
  });

  function decide(clause: ReviewClause, action: "approve" | "reject" | "correct", concepts?: string[]) {
    const verb = { approve: "Approved", reject: "Rejected", correct: "Corrected" }[action];
    const present = { approve: "approved", reject: "rejected", correct: "corrected" }[action];
    focusAfter.current = { clauseId: clause.id, index: flat.indexOf(clause), versionId: clause.versionId };
    startTransition(() => setHidden((current) => new Set(current).add(clause.id)));
    setPicking(null);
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
    if (isEditableTarget(event.target) || !(event.target as Element).closest(".rvw-clause")) return;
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
    if (command === "correct") setPicking(clause.id);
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
    signInWith(value);
  }
  function signInWith(value: string) {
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
    notify("Signed out");
  }

  if (!token || (!data && loadError))
    return (
      <div className="frame rvw">
        <h1 className="rvw-title">Review</h1>
        <form className="rvw-signin" onSubmit={signIn} noValidate>
          <TextField
            className="rvw-token"
            label="Operator token"
            type="password"
            value={draft}
            onChange={setDraft}
            inputRef={tokenRef}
            autoComplete="off"
            spellCheck="false"
            name="token"
            hint="Operators check uncertain clauses, publish versions and manage tracked apps. Ask the tracker admin for a token."
            error={
              loadError
                ? token
                  ? `That token was not accepted (${loadError}). Check it and sign in again.`
                  : loadError
                : undefined
            }
          />
          <Button type="submit" variant="primary" className="rvw-signin-submit">
            Sign in
          </Button>
        </form>
        {isDemo && (
          // The demo's operator token is public: anyone shown the demo may review, publish and reset it.
          <div className="demo-signin">
            <p>
              Demo token <span className="demo-mono" translate="no">{DEMO_TOKEN}</span>
              <CopyButton text={DEMO_TOKEN} what="demo token" />
            </p>
            <Button variant="secondary" onPress={() => signInWith(DEMO_TOKEN)}>
              Sign in with the demo token
            </Button>
          </div>
        )}
      </div>
    );

  if (!data)
    return (
      <div className="frame rvw" aria-busy="true">
        <p className="sr-only" role="status">
          Loading the review queue…
        </p>
        <h1 className="rvw-title">Review</h1>
        <div className="rvw-skeleton" aria-hidden="true">
          <TextBar width="220px" />
          <TextBar className="ui-textbar--title" width="240px" />
          <TextBar width="100%" />
          <TextBar width="88%" />
          <TextBar width="40%" />
        </div>
      </div>
    );

  const inReview = data.queue.inReview;
  const pendingOf = (version: ReviewVersion) =>
    Math.max(
      0,
      version.pendingClauses -
        data.queue.lowConfidence.filter((c) => c.versionId === version.id && hidden.has(c.id)).length,
    );

  return (
    <div className="frame rvw" aria-busy={loading || undefined}>
      <header className="rvw-head">
        <h1 className="rvw-title">Review</h1>
        <p className="rvw-operator">
          Signed in as <strong>{data.me.name}</strong>
          <span aria-hidden="true">·</span>
          <Button variant="quiet" onPress={signOut}>
            Sign out
          </Button>
        </p>
      </header>
      <ErrorLine message={loadError && `The queue could not refresh (${loadError}). Reload the page to try again.`} />

      {isDemo && (
        <DemoPanel
          token={token}
          onReset={() => {
            // a reset starts every app's history (and crawl runs) afresh: forget the followed runs
            setEpoch((n) => n + 1);
            void refresh(token);
          }}
        />
      )}

      <section className="rvw-section" aria-labelledby="rvw-clauses-title" onKeyDown={onQueueKey}>
        <SectionTitle id="rvw-clauses-title" title="Clauses to check" count={flat.length} />
        {flat.length > 0 ? (
          <>
            <p className="rvw-keys" aria-hidden="true">
              <Kbd>J</Kbd>
              <Kbd>K</Kbd> next and previous clause
              <span className="rvw-keys-gap" />
              <Kbd>A</Kbd> approve
              <span className="rvw-keys-gap" />
              <Kbd>R</Kbd> reject
              <span className="rvw-keys-gap" />
              <Kbd>C</Kbd> correct
            </p>
            <p className="sr-only" id="rvw-keys-said">
              Keys while a clause has focus: J or down arrow for the next clause, K or up arrow for the previous one, A to
              approve, R to reject, C to correct its concepts.
            </p>
            <ol className="rvw-list rvw-clauses">
              {flat.map((clause, i) => {
                const key = `clause-${clause.id}`;
                // A decided clause collapses and fades; the next one glides into the selected place.
                return (
                  <ViewTransition key={clause.id} exit="vt-row-out" update="vt-glide" default="none">
                    <ClauseRow
                      clause={clause}
                      version={inReview.find((v) => v.id === clause.versionId)}
                      selected={i === index}
                      picking={picking === clause.id}
                      concepts={data.concepts}
                      busy={busyKey === key}
                      error={errors[key]}
                      register={(el) => {
                        if (el) clauseEls.current.set(clause.id, el);
                        else clauseEls.current.delete(clause.id);
                      }}
                      onSelect={() => setSelected(i)}
                      onDecide={(action, ids) => decide(clause, action, ids)}
                      onPicking={(open) => {
                        setSelected(i);
                        setPicking(open ? clause.id : null);
                      }}
                    />
                  </ViewTransition>
                );
              })}
            </ol>
          </>
        ) : (
          <p className="rvw-empty">No clause needs a decision. New captures with uncertain clauses appear here.</p>
        )}
      </section>

      {/* The sections below the queue glide up when a decided clause leaves it. */}
      <ViewTransition update="vt-glide" default="none">
        <section className="rvw-section" aria-labelledby="rvw-versions-title">
          <SectionTitle id="rvw-versions-title" title="Versions in review" count={inReview.length} />
          {inReview.length ? (
            <ol className="rvw-list">
              {inReview.map((version) => (
                <VersionRow
                  key={version.id}
                  version={version}
                  pending={pendingOf(version)}
                  run={run}
                  token={token}
                  busyKey={busyKey}
                  errors={errors}
                />
              ))}
            </ol>
          ) : (
            <p className="rvw-empty">No version is waiting for review.</p>
          )}
        </section>
      </ViewTransition>

      <ViewTransition update="vt-glide" default="none">
        <section className="rvw-section" aria-labelledby="rvw-rejected-title">
          <SectionTitle id="rvw-rejected-title" title="Rejected versions" count={data.queue.rejected.length} />
          {data.queue.rejected.length ? (
            <ol className="rvw-list">
              {data.queue.rejected.map((version) => (
                <li className="rvw-item" key={version.id}>
                  <h3 className="rvw-h3">{versionName(version)}</h3>
                  <p className="rvw-meta">
                    {documentName(version.sourceUrl)} · captured{" "}
                    <time dateTime={version.capturedAt}>{formatDate(version.capturedAt)}</time>
                  </p>
                  <p className="rvw-text">
                    <span className="rvw-fact-label">Reason: </span>
                    {version.rejectionReason || "No reason recorded."}
                  </p>
                  {version.lastRun && (
                    <Disclosure
                      className="rvw-report-disclosure"
                      title={
                        <>
                          Show report
                          <span className="rvw-report-run">
                            {/* The leading space keeps the button's name "Show report attempt 1, …"; it
                                collapses at the start of the inline-block, so the margin sets the gap. */}
                            {" "}
                            attempt {version.lastRun.attempt}, {version.lastRun.outcome}
                          </span>
                        </>
                      }
                    >
                      <pre className="rvw-report" tabIndex={0} aria-label={`Run report for ${versionName(version)}`}>
                        {prettyReport(version.lastRun.report)}
                      </pre>
                    </Disclosure>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="rvw-empty">No rejected versions.</p>
          )}
        </section>
      </ViewTransition>

      <ViewTransition update="vt-glide" default="none">
        <section className="rvw-section" aria-labelledby="rvw-anchor-title">
          <SectionTitle id="rvw-anchor-title" title="Anchor pending" count={data.queue.anchorPending.length} />
          {data.queue.anchorPending.length ? (
            <ol className="rvw-list">
              {data.queue.anchorPending.map((version) => {
                const key = `anchor-${version.id}`;
                const name = versionName(version);
                return (
                  <li className="rvw-item rvw-anchor" key={version.id}>
                    <div>
                      <h3 className="rvw-h3">{name}</h3>
                      {version.anchorError ? (
                        <p className="ui-error">
                          <ErrorMark />
                          <span>Last attempt failed: {version.anchorError}</span>
                        </p>
                      ) : (
                        <p className="rvw-meta">Waiting for the anchoring worker.</p>
                      )}
                      <ErrorLine message={errors[key]} />
                    </div>
                    <Button
                      variant="secondary"
                      isLoading={busyKey === key}
                      loadingLabel="Retrying…"
                      onPress={() =>
                        void run(
                          key,
                          () => api.versionAction(token, version.id, "retry-anchor"),
                          () => `Retrying the anchor for ${name}`,
                          (detail) => `The retry could not start (${detail}). Try again in a minute.`,
                        )
                      }
                    >
                      Retry anchor<span className="sr-only"> for {name}</span>
                    </Button>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="rvw-empty">Every published version is anchored or on its way.</p>
          )}
        </section>
      </ViewTransition>

      <ViewTransition update="vt-glide" default="none">
        <section className="rvw-section" aria-labelledby="rvw-apps-title">
          <SectionTitle id="rvw-apps-title" title="Tracked apps" count={data.services.tracked.filter((s) => s.active).length} />
          <ul className="rvw-list">
            {data.services.tracked.map((service) => (
              <TrackedRow
                key={`${epoch}-${service.slug}`}
                service={service}
                run={run}
                token={token}
                busyKey={busyKey}
                errors={errors}
                onChange={() => void refresh(token)}
              />
            ))}
          </ul>
          <div className="rvw-forms">
            <AddApp data={data} run={run} token={token} error={errors.add} />
            <SnapshotUpload data={data} run={run} token={token} error={errors.snapshot} />
          </div>
        </section>
      </ViewTransition>
    </div>
  );
}
