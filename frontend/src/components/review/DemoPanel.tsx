import { useCallback, useEffect, useRef, useState } from "react";
import { api, apiUrl } from "../../lib/api";
import { nextLine, pageTitle, publishedLine, resetLine, stepLine, type DemoPage, type DemoSite } from "../../lib/demo";
import { errorMessage, shortUrl } from "../../lib/helpers";
import { Button } from "../ui/Button";
import { CopyButton } from "../ui/Copy";
import { ConfirmDialog } from "../ui/Dialog";
import { ExternalArrow } from "../ui/icons";
import { ErrorLine } from "../ui/Marks";
import { ProgressLine, TextBar } from "../ui/Overlay";
import { useToast } from "../ui/Toast";
import { useLoad } from "../ui/load";

const pageKey = (page: Pick<DemoPage, "slug" | "doc">) => `${page.slug}-${page.doc}`;

/** A download drawn as a secondary button (a file link, so it stays an <a>). */
function DownloadLink({ href, fileName, children }: { href: string; fileName: string; children: string }) {
  return (
    <a className="ui-button ui-button--secondary" href={href} download={fileName}>
      <span className="ui-button-stack">
        <span className="ui-button-label" data-active="true">
          {children}
        </span>
      </span>
    </a>
  );
}

/**
 * Demo only, first on Review: the demo website (each fictional page, what it shows now and what its
 * next prepared version changes), the FitTrack snapshot sample and "Reset the demo". Publishing a next
 * version only changes the website; the presenter then presses Re-crawl, as on the live tracker.
 */
export function DemoPanel({ token, onReset }: { token: string; /** A reset finished: the page reloads its data. */ onReset: () => void }) {
  const notify = useToast();
  const config = useLoad(api.config, []);
  const [site, setSite] = useState<DemoSite | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const changed = useRef(onReset);
  useEffect(() => {
    changed.current = onReset;
  });

  const load = useCallback(async () => {
    try {
      const next = await api.demoSite(token);
      setSite(next);
      setLoadError("");
      return next;
    } catch (err) {
      setLoadError(errorMessage(err));
      return null;
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  // While a reset runs, look again every 2 seconds; when it ends, the queue below is reloaded.
  const running = site?.reset.running ?? false;
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(async () => {
      const next = await load();
      if (next && !next.reset.running) {
        changed.current();
        notify(next.reset.error ? "The demo could not be reset. The reason is under Reset the demo." : "The demo is back at its starting point");
      } else if (!next) setSite((now) => (now ? { ...now } : now)); // poll again after a failed look
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [running, site, load, notify]);

  async function publishNext(page: DemoPage) {
    const key = pageKey(page);
    setBusy(key);
    setErrors((now) => ({ ...now, [key]: "" }));
    try {
      const updated = await api.demoNext(token, page.slug, page.doc);
      notify(publishedLine(updated));
      await load();
    } catch (err) {
      setErrors((now) => ({ ...now, [key]: `The demo website could not publish it (${errorMessage(err)}). Reload the page and try again.` }));
    }
    setBusy(null);
  }

  async function reset() {
    setBusy("reset");
    setErrors((now) => ({ ...now, reset: "" }));
    try {
      const started = await api.demoReset(token);
      setSite((now) => (now ? { ...now, reset: started.reset } : now));
    } catch (err) {
      setErrors((now) => ({ ...now, reset: `The reset could not start (${errorMessage(err)}). Try again in a moment.` }));
    }
    setBusy(null);
  }

  const contract = site?.contractAddress;
  const explorer = config.data?.etherscanBaseUrl?.replace(/\/$/, "");
  return (
    <section className="rvw-section demo-panel" aria-labelledby="rvw-demo-title">
      <h2 className="rvw-h2" id="rvw-demo-title" tabIndex={-1}>
        Demo website
      </h2>
      <p className="rvw-meta demo-lede">
        The fictional apps’ own policy pages. Publish a page’s next version here, then press Re-crawl on that app under
        Tracked apps.
        {contract && explorer && (
          <>
            {" "}
            Anchors go to the demo’s own contract{" "}
            <a href={`${explorer}/address/${contract}`} target="_blank" rel="noreferrer" className="demo-mono" translate="no">
              {contract.slice(0, 6)}…{contract.slice(-4)}
              <span className="sr-only"> (opens Etherscan in a new tab)</span>
            </a>
            .
          </>
        )}
      </p>
      <ErrorLine message={loadError && `The demo website could not be loaded (${loadError}). Reload the page to try again.`} />
      {!site ? (
        !loadError && (
          <div className="rvw-skeleton" aria-hidden="true">
            <TextBar width="240px" />
            <TextBar width="100%" />
            <TextBar width="70%" />
          </div>
        )
      ) : (
        <>
          <ol className="rvw-list">
            {site.pages.map((page) => {
              const key = pageKey(page);
              return (
                <li className="rvw-item demo-page" key={key}>
                  <div className="demo-page-text">
                    <h3 className="rvw-h3">{pageTitle(page)}</h3>
                    <p className="rvw-meta">
                      <a className="demo-site-link" href={apiUrl(page.sitePath)} target="_blank" rel="noreferrer" translate="no">
                        {shortUrl(page.url)}
                        <ExternalArrow />
                        <span className="sr-only"> on the demo website (opens in a new tab)</span>
                      </a>
                      <span aria-hidden="true"> · </span>
                      <span className="demo-step">{stepLine(page)}</span>
                    </p>
                    <p className="rvw-text demo-next" id={`demo-next-${key}`}>
                      {nextLine(page)}
                    </p>
                  </div>
                  {page.next && (
                    <div className="rvw-actions demo-page-actions">
                      <Button
                        variant="secondary"
                        isLoading={busy === key}
                        loadingLabel="Publishing on the website…"
                        isDisabled={running}
                        aria-describedby={`demo-next-${key}`}
                        onPress={() => void publishNext(page)}
                      >
                        Publish the next version on the demo website
                        <span className="sr-only"> for the {pageTitle(page)}</span>
                      </Button>
                    </div>
                  )}
                  <ErrorLine className="demo-page-error" message={errors[key]} />
                </li>
              );
            })}
          </ol>
          <div className="rvw-forms demo-tools">
            <div className="rvw-form">
              <h3 className="rvw-h3">{site.snapshotSample.appName} terms snapshot</h3>
              <p className="rvw-meta">
                Its robots.txt asks crawlers not to fetch the terms, so a re-crawl skips them. Download the page as a
                browser saves it, then upload it under Upload a snapshot with this source address:
              </p>
              <p className="demo-source">
                <span className="demo-mono" translate="no">
                  {site.snapshotSample.sourceUrl}
                </span>
                <CopyButton text={site.snapshotSample.sourceUrl} what="source address" />
              </p>
              <div className="rvw-form-actions">
                <DownloadLink href={apiUrl(site.snapshotSample.download)} fileName={site.snapshotSample.fileName}>
                  Download the snapshot file
                </DownloadLink>
              </div>
            </div>
            <div className="rvw-form">
              <h3 className="rvw-h3">Reset the demo</h3>
              <p className="rvw-meta">
                Every fictional app goes back to its starting point: database, graph and demo website. Anchors already on
                chain are found again, so a reset sends no transaction.
              </p>
              <div className="rvw-form-actions">
                <ConfirmDialog
                  title="Reset the demo?"
                  confirmLabel="Reset the demo"
                  onConfirm={() => void reset()}
                  trigger={
                    <Button variant="secondary" isLoading={running || busy === "reset"} loadingLabel="Resetting…">
                      Reset the demo
                    </Button>
                  }
                >
                  <p>
                    Captures, review decisions and website versions from this session are replaced by the seed. It takes
                    about a minute; the demo keeps working meanwhile.
                  </p>
                </ConfirmDialog>
              </div>
              {running && <ProgressLine label="Resetting the demo" />}
              <p className="rvw-result" aria-live="polite">
                {resetLine(site.reset)}
              </p>
              <ErrorLine message={errors.reset} />
            </div>
          </div>
        </>
      )}
    </section>
  );
}
