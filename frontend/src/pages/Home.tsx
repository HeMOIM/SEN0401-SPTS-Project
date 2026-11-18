import { useDeferredValue, useEffect, useMemo, useRef, useState, ViewTransition, type KeyboardEvent } from "react";
import { api, type Comparison, type VersionDetail } from "../lib/api";
import { memoApi, prefetchService } from "../lib/memo";
import { stripName } from "../lib/motion";
import { errorMessage, formatDate, plural } from "../lib/helpers";
import { homeApp, matchApps, sortApps, type HomeApp } from "../lib/home";
import { alignRow, changeCounts, changeInfo, countWords, docLength, topConcepts } from "../lib/trail";
import { moveIndex } from "../lib/keyboard";
import { isDemo } from "../lib/demo";
import { Strip } from "../components/trail/Trail";
import { isLoaded, type Loaded } from "../components/trail/data";
import { TextField } from "../components/ui/TextField";
import { Button } from "../components/ui/Button";
import { ErrorLine } from "../components/ui/Marks";
import { TextBar } from "../components/ui/Overlay";
import { useTitle } from "../components/ui/load";
import { MotionLink, useGo } from "../components/ui/motion";

interface StripData {
  detail?: Loaded<VersionDetail>;
  comparison?: Loaded<Comparison>;
}

/**
 * Every tracked app with its state: GET /services, then each app's version list (all states). Then,
 * for apps with a published version, that version's clauses and its comparison with the published
 * version before it (comparisons one at a time: the API's SPARQL parser is not safe under
 * concurrent cold starts).
 */
function useHomeData() {
  const [state, setState] = useState<{ apps?: HomeApp[]; error?: string }>({});
  const [strips, setStrips] = useState(new Map<string, StripData>());
  useEffect(() => {
    let live = true;
    const now = Date.now();
    api
      .services()
      .then(async (list) => {
        const all = await Promise.all(list.map((s) => memoApi.versions(s.slug).catch(() => null)));
        if (live) setState({ apps: sortApps(list.map((s, i) => homeApp(s, all[i], now))) });
      })
      .catch((error: unknown) => live && setState({ error: errorMessage(error) }));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!state.apps) return;
    let live = true;
    const put = (slug: string, patch: StripData) =>
      live && setStrips((map) => new Map(map).set(slug, { ...map.get(slug), ...patch }));
    const fail = (error: unknown) => new Error(errorMessage(error));
    let queue: Promise<unknown> = Promise.resolve();
    for (const app of state.apps) {
      const strip = app.strip;
      if (!strip) continue;
      memoApi.version(app.slug, strip.versionNo).then(
        (detail) => put(app.slug, { detail }),
        (error: unknown) => put(app.slug, { detail: fail(error) }),
      );
      const from = strip.previousVersionNo;
      if (from != null)
        queue = queue.then(() =>
          memoApi.compare(app.slug, from, strip.versionNo).then(
            (comparison) => put(app.slug, { comparison }),
            (error: unknown) => put(app.slug, { comparison: fail(error) }),
          ),
        );
    }
    return () => {
      live = false;
    };
  }, [state.apps]);

  return { ...state, strips };
}

/** What the row's strip says in words: counts and categories of the change, or what the version covers. */
function stripWords(app: HomeApp, data: StripData | undefined) {
  const detail = data?.detail;
  if (!app.strip || !isLoaded(detail)) return { under: "", said: "" };
  const size = plural(detail.clauses.length, "clause");
  if (app.strip.previousVersionNo == null) {
    const covers = topConcepts(detail.clauses);
    const under = covers.length ? `Covers: ${covers.join(", ")}` : "First published version";
    return { under, said: `${size}, first published version. ${under}.` };
  }
  const comparison = data?.comparison;
  if (comparison instanceof Error) return { under: "Changes could not load", said: `${size}.` };
  if (!comparison) return { under: "", said: `${size}.` };
  const counts = countWords(changeCounts(comparison.changes)) || "No clause changed";
  const categories = [...new Set(comparison.categories.map((c) => c.label))].join(", ");
  const under = categories ? `${counts} · ${categories}` : counts;
  return { under, said: `${size}, ${counts} since version ${app.strip.previousVersionNo}${categories ? `: ${categories}` : ""}.` };
}

function AppRow({ app, data, index }: { app: HomeApp; data?: StripData; index: number }) {
  const saidId = `home-said-${app.slug}`;
  const detail = data?.detail;
  const comparison = data?.comparison;
  const waitingForChanges = app.strip?.previousVersionNo != null && comparison === undefined;
  const clauses = useMemo(
    () =>
      isLoaded(detail)
        ? alignRow(detail.clauses, isLoaded(comparison) ? changeInfo(comparison.changes) : new Map())
        : undefined,
    [detail, comparison],
  );
  const { under, said } = stripWords(app, data);
  const when = app.date ? formatDate(app.date) : "";
  const docsSaid = app.docs.length ? ` ${app.docs.join(". ")}.` : "";
  const summary =
    app.kind === "published"
      ? `${app.category}. ${app.recent ? "Changed recently, " : `${app.verb} `}${when}.${docsSaid} Newest published version, ${app.strip?.docName.toLowerCase()}: ${said || "loading."}`
      : `${app.category}. ${app.statusWords}${when ? `, captured ${when}` : ""}.${docsSaid}`;
  return (
    <li className="home-row" data-kind={app.kind}>
      <p className="home-id">
        {/* Pointing at or focusing the name fetches the app ahead, so its page (and the strip shared
            with it) is drawn on the first frame of the transition. */}
        <MotionLink
          direction="forward"
          className="home-name"
          to={`/service/${encodeURIComponent(app.slug)}`}
          aria-describedby={saidId}
          translate="no"
          onPointerEnter={() => prefetchService(app.slug)}
          onFocus={() => prefetchService(app.slug)}
        >
          {app.name}
        </MotionLink>
        <span className="home-category" aria-hidden="true">
          {app.category}
        </span>
      </p>
      <div className="home-strip" aria-hidden="true">
        {app.kind === "published" ? (
          clauses && app.strip && !waitingForChanges ? (
            // The same version's row on the app page: the strip carries over in the transition.
            <ViewTransition name={stripName(app.slug, app.strip.versionNo)} share="vt-strip" default="none">
              <Strip clauses={clauses} longestChars={docLength(clauses)} rowIndex={index} />
            </ViewTransition>
          ) : (
            <div className="tr-loading home-loading">
              <span>{detail instanceof Error ? "Clauses could not load" : "Reading clauses…"}</span>
            </div>
          )
        ) : (
          <p className="home-waiting">{app.statusWords}</p>
        )}
        {under && <p className="home-under">{under}</p>}
      </div>
      <p className="home-side" aria-hidden="true">
        {when && (
          <span className="home-when">
            {app.recent ? (
              <>
                <strong className="home-recent">Changed recently</strong> · {when}
              </>
            ) : app.statusWords?.startsWith("Captured") ? (
              when
            ) : (
              `${app.verb} ${when}`
            )}
          </span>
        )}
        {app.docs.map((line) => (
          <span className="home-docs" key={line}>
            {line}
          </span>
        ))}
      </p>
      <p className="sr-only" id={saidId}>
        {summary}
      </p>
    </li>
  );
}

function HomeSkeleton() {
  return (
    <ul className="home-list home-list--skeleton" aria-hidden="true">
      {Array.from({ length: 6 }, (_, i) => (
        <li className="home-row" key={i}>
          <div className="home-id">
            <TextBar width="120px" />
            <TextBar width="80px" />
          </div>
          <div className="home-strip">
            <div className="tr-loading home-loading" />
          </div>
          <div className="home-side">
            <TextBar width="60%" />
            <TextBar width="80%" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function Home() {
  useTitle();
  const go = useGo();
  const { apps, error, strips } = useHomeData();
  const [query, setQuery] = useState("");
  // The list follows a deferred copy of the query: the filter renders as a transition, so leaving
  // rows fade and collapse and the rows that stay glide up (list identity), while typing stays live.
  const deferredQuery = useDeferredValue(query);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const shown = useMemo(() => (apps ? matchApps(apps, deferredQuery) : []), [apps, deferredQuery]);
  const q = deferredQuery.trim();

  const status = !apps
    ? error
      ? ""
      : "Loading the tracked apps…"
    : q
      ? shown.length
        ? `${shown.length} of ${plural(apps.length, "app")} ${shown.length === 1 ? "matches" : "match"} “${q}”`
        : `No tracked app matches “${q}”.`
      : `${plural(apps.length, "tracked app")}, latest change first`;

  const links = () => Array.from(listRef.current?.querySelectorAll<HTMLAnchorElement>("a.home-name") ?? []);
  const focusAt = (index: number) => (index < 0 ? inputRef.current?.focus() : links()[index]?.focus());

  function onInputKey(event: KeyboardEvent) {
    if (event.key === "ArrowDown" && shown.length) {
      event.preventDefault();
      focusAt(0);
    } else if (event.key === "Enter" && query.trim() && apps) {
      const first = matchApps(apps, query)[0];
      if (!first) return;
      event.preventDefault();
      go(`/service/${encodeURIComponent(first.slug)}`, "forward");
    }
  }
  function onListKey(event: KeyboardEvent<HTMLUListElement>) {
    const all = links();
    const index = all.indexOf(document.activeElement as HTMLAnchorElement);
    if (index < 0) return;
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    if (event.key in moves) {
      event.preventDefault();
      focusAt(moveIndex(index, moves[event.key], all.length, -1));
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      focusAt(event.key === "Home" ? 0 : all.length - 1);
    } else if (event.key === "Escape") {
      event.preventDefault();
      focusAt(-1);
    }
  }

  return (
    <div className="frame home">
      <h1 className="sr-only">ClauseTrail: tracked apps</h1>
      <div className="home-search">
        <TextField
          className="home-search-field"
          label="Find an app"
          placeholder="Name or category, e.g. messaging"
          value={query}
          onChange={setQuery}
          onKeyDown={onInputKey}
          inputRef={inputRef}
          autoComplete="off"
          spellCheck="false"
          name="q"
          aria-controls="home-list"
          aria-describedby="home-status home-keys"
          slashFocus
        />
        <kbd className="home-kbd" aria-hidden="true">
          /
        </kbd>
      </div>
      <p className="home-status" id="home-status" role="status">
        {status}
      </p>
      <p className="sr-only" id="home-keys">
        Down arrow moves into the list, Enter opens the first match.
      </p>
      <ErrorLine
        className="home-error"
        message={error && `The app list could not load (${error}). Check your connection, then reload the page.`}
      />
      {!apps && !error && <HomeSkeleton />}
      {apps && shown.length > 0 && (
        <ul id="home-list" ref={listRef} className="home-list" aria-label="Tracked apps, latest change first" onKeyDown={onListKey}>
          {shown.map((app, i) => (
            <ViewTransition key={app.slug} enter="vt-row-in" exit="vt-row-out" update="vt-glide" default="none">
              <AppRow app={app} data={strips.get(app.slug)} index={i} />
            </ViewTransition>
          ))}
        </ul>
      )}
      {apps && q && shown.length === 0 && (
        <div className="home-empty">
          <p>Try a category such as messaging or video.</p>
          <Button
            variant="secondary"
            onPress={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
          >
            Clear the search
          </Button>
        </div>
      )}
      {!isDemo && (
        // A plain link: the demo is its own app under /demo (another router base and API).
        <p className="home-demo">
          See how it works with fictional apps: <a href="/demo/">Open the demo</a>
        </p>
      )}
    </div>
  );
}
