import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { formatDate, plural } from "../lib/helpers";
import { moveIndex } from "../lib/keyboard";
import { ErrorNotice, Loading, Page, Reveal, Skeleton, Tags, useLoad } from "../components/ui";

function RowsSkeleton({ rows, className }: { rows: number; className: string }) {
  return (
    <ul className={className}>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="skeleton-row">
          <Skeleton width="22%" />
          <Skeleton width="38%" />
          <Skeleton width="18%" />
        </li>
      ))}
    </ul>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const [query, setQuery] = useState(""),
    [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [query]);
  const services = useLoad(() => api.services(debounced), [debounced]);
  const recent = useLoad(api.recent, []);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const results = services.data ?? [];
  const settling = query.trim() !== debounced || services.loading;
  const status = settling
    ? "Searching…"
    : services.error
      ? ""
      : debounced
        ? `${plural(results.length, "app")} ${results.length === 1 ? "matches" : "match"} “${debounced}”`
        : `${plural(results.length, "app")} tracked`;

  const links = () => Array.from(listRef.current?.querySelectorAll<HTMLAnchorElement>("a") ?? []);
  const focusResult = (index: number) =>
    index < 0 ? inputRef.current?.focus() : links()[index]?.focus();

  function onInputKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && results.length) {
      event.preventDefault();
      focusResult(0);
    } else if (event.key === "Enter" && results[0] && !settling) {
      event.preventDefault();
      navigate(`/service/${results[0].slug}`);
    }
  }
  function onListKey(event: KeyboardEvent<HTMLUListElement>) {
    const all = links();
    const index = all.indexOf(document.activeElement as HTMLAnchorElement);
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    if (event.key in moves) {
      event.preventDefault();
      focusResult(moveIndex(index, moves[event.key], all.length, -1));
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      focusResult(event.key === "Home" ? 0 : all.length - 1);
    } else if (event.key === "Escape") {
      event.preventDefault();
      focusResult(-1);
    }
  }

  return (
    <Page>
      <section className="explore" aria-labelledby="search-title">
        <h1 id="search-title" className="display">
          Search tracked apps
        </h1>
        <div className="search-field">
          <label htmlFor="app-search" className="sr-only">
            Search apps by name or category
          </label>
          <input
            ref={inputRef}
            id="app-search"
            name="q"
            type="search"
            className="search-input"
            placeholder="Search apps or categories"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKey}
            aria-controls="search-results"
            aria-describedby="search-status search-help"
            data-slash-focus
          />
          <kbd className="search-kbd" aria-hidden="true" title="Press / to search">
            /
          </kbd>
        </div>
        <div className="search-meta">
          <p id="search-status" className="search-status" role="status">
            {status}
          </p>
          <p id="search-help" className="search-help">
            <kbd>↓</kbd> moves into the results, <kbd>Enter</kbd> opens one
          </p>
        </div>
        <ErrorNotice
          message={
            services.error &&
            `The app list could not load (${services.error}). Check your connection and search again.`
          }
        />
        {services.loading && !services.data ? (
          <Loading label="Loading apps…">
            <RowsSkeleton rows={3} className="results" />
          </Loading>
        ) : (
          !services.error && (
            <ul
              id="search-results"
              ref={listRef}
              className="results"
              aria-label="Matching apps"
              aria-busy={settling}
              onKeyDown={onListKey}
            >
              {results.map((service) => (
                <li key={service.slug}>
                  <Link className="app-row" to={`/service/${service.slug}`}>
                    <span className="result-name">{service.name}</span>
                    <span className="result-category">{service.category}</span>
                    <span className="result-versions tabular">
                      {plural(service.versionCount, "version")}
                    </span>
                    <span className="result-date">
                      Latest capture{" "}
                      <time className="tabular" dateTime={service.latestVersion?.capturedAt}>
                        {formatDate(service.latestVersion?.capturedAt)}
                      </time>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        )}
        {!settling && !services.error && results.length === 0 && (
          <div className="empty">
            <p>No tracked app matches “{debounced}”. Try a category such as messaging or video.</p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
            >
              Clear the search
            </button>
          </div>
        )}
      </section>

      <section className="changelog" aria-labelledby="recent-title">
        <h2 id="recent-title">Recently changed</h2>
        <ErrorNotice
          message={
            recent.error &&
            `Recent changes could not load (${recent.error}). Reload the page to try again.`
          }
        />
        {recent.loading && !recent.data ? (
          <Loading label="Loading recent changes…">
            <RowsSkeleton rows={3} className="changelog-list" />
          </Loading>
        ) : (
          recent.data && (
            <Reveal>
              <ol className="changelog-list">
                {recent.data.map((item) => (
                  <li className="changelog-row" key={`${item.slug}-${item.version.versionNo}`}>
                    <time className="changelog-date tabular" dateTime={item.version.capturedAt}>
                      {formatDate(item.version.capturedAt)}
                    </time>
                    <p className="changelog-title">
                      <Link to={`/service/${item.slug}`} className="changelog-app">
                        {item.name}
                      </Link>{" "}
                      <span className="changelog-version">version {item.version.versionNo}</span>
                    </p>
                    {item.version.changedCategories?.length ? (
                      <Tags
                        items={item.version.changedCategories}
                        label={`Categories changed in ${item.name} version ${item.version.versionNo}`}
                      />
                    ) : (
                      <p className="muted small">First capture, nothing to compare yet</p>
                    )}
                  </li>
                ))}
              </ol>
            </Reveal>
          )
        )}
        {recent.data?.length === 0 && (
          <p className="empty">No changes recorded yet. Changes appear here after a second capture of an app.</p>
        )}
      </section>
    </Page>
  );
}
