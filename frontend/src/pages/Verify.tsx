import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, apiUrl, type Config, type Timeline } from "../lib/api";
import { documentName, errorMessage, formatDate, hashesEqual, plural, published, sha256 } from "../lib/helpers";
import {
  anchorNote,
  blockTimeWords,
  chainName,
  explorerUrl,
  hashGroups,
  isLocalChain,
  sameGroups,
  shortHex,
  versionOptionLabel,
} from "../lib/verify";
import { alignRow, changeInfo, docLength } from "../lib/trail";
import { Strip } from "../components/trail/Trail";
import { isLoaded, useTrailCache } from "../components/trail/data";
import { Select } from "../components/ui/Select";
import { SegmentedChoice } from "../components/ui/Choice";
import { FileDrop } from "../components/ui/DropZone";
import { Button } from "../components/ui/Button";
import { CopyButton } from "../components/ui/Copy";
import { ErrorLine, ErrorMark } from "../components/ui/Marks";
import { ProgressLine } from "../components/ui/Overlay";
import { ExternalArrow } from "../components/ui/icons";
import { useLoad, useTitle } from "../components/ui/load";
import { isDemo } from "../lib/demo";

type Source = "tracked" | "upload";
type Verdict = "match" | "mismatch" | "unanchored";

interface Checked {
  slug: string;
  versionNo: number;
  source: Source;
  computed: string;
}
interface AnchorRecord {
  recorded: string;
  clauseRoot: string;
  blockTime: bigint;
  anchorTx: string | null;
}
type Outcome = (Checked & AnchorRecord & { kind: Verdict }) | (Checked & { kind: "unreachable"; detail: string });
type Compared = Checked & AnchorRecord & { kind: "match" | "mismatch" };

/** Match or mismatch: a fingerprint is recorded, so the two can be compared. */
const compared = (outcome: Outcome): outcome is Compared => outcome.kind === "match" || outcome.kind === "mismatch";

const SOURCES = [
  { id: "tracked", label: "Tracked copy" },
  { id: "upload", label: "Upload a file" },
];

const verdictOf = (blockTime: bigint, computed: string, recorded: string): Verdict =>
  blockTime === 0n ? "unanchored" : hashesEqual(computed, recorded) ? "match" : "mismatch";

/** The text ClauseTrail fingerprinted for a version, as a file to compare with one's own copy. */
function TrackedCopyLink({ slug, versionNo }: { slug: string; versionNo: number }) {
  return (
    <a
      className="vfy-download-link"
      href={apiUrl(`/services/${encodeURIComponent(slug)}/versions/${versionNo}/text`)}
      download={`${slug}-v${versionNo}.txt`}
    >
      Download the tracked copy (.txt)
    </a>
  );
}

/** The two fingerprints as 8 groups each, compared left to right (40ms apart, done by 400ms). */
function HashLines({ outcome, chain }: { outcome: Outcome; chain: string }) {
  const same = compared(outcome) ? sameGroups(outcome.computed, outcome.recorded) : null;
  const from = outcome.source === "tracked" ? "the tracked copy" : "your file";
  const line = (hash: string) => (
    <>
      <p className="vfy-hash" aria-hidden="true">
        {hashGroups(hash).map((group, g) => (
          <span
            key={g}
            className="vfy-group"
            data-same={same ? String(same[g]) : undefined}
            style={{ "--g": g } as CSSProperties}
          >
            {group}
          </span>
        ))}
      </p>
      <p className="sr-only">{hash.replace(/^0x/i, "")}</p>
    </>
  );
  return (
    <div className="vfy-hashes" data-compared={same ? true : undefined}>
      <p className="vfy-hash-label">
        Computed in this browser <span className="vfy-hash-from">from {from}</span>
      </p>
      {line(outcome.computed)}
      <p className="vfy-hash-label">Recorded on {chain}</p>
      {compared(outcome) ? (
        line(outcome.recorded)
      ) : (
        <p className="vfy-hash-none">
          {outcome.kind === "unreachable"
            ? "Not read: the contract could not be reached."
            : `Nothing recorded for version ${outcome.versionNo}.`}
        </p>
      )}
    </div>
  );
}

function VerdictBlock({ outcome, onRetry, retrying }: { outcome: Outcome; onRetry: () => void; retrying: boolean }) {
  if (outcome.kind === "unreachable")
    return (
      <div className="vfy-verdict" data-kind="unreachable">
        <h2 className="vfy-unreachable" id="vfy-verdict">
          <ErrorMark />
          Could not reach Ethereum
        </h2>
        <p className="vfy-verdict-line">
          The fingerprint above was computed, but the record could not be read ({outcome.detail}). No verdict
          without the record.
        </p>
        <Button variant="secondary" onPress={onRetry} isLoading={retrying} loadingLabel="Trying again…">
          Try again
        </Button>
      </div>
    );
  return (
    <div className="vfy-verdict" data-kind={outcome.kind}>
      <h2 className="vfy-word" id="vfy-verdict">
        {/* The mark draws as the verdict lands: the filled square grows from its centre, the
            hollow square's outline and the "≠" strokes draw along their length. */}
        {outcome.kind === "mismatch" ? (
          <svg className="vfy-ne" viewBox="0 0 28 28" width="28" height="28" aria-hidden="true" focusable="false">
            {["M2 10.5H26", "M2 18.5H26", "M19.5 2.5 8.5 26"].map((d, i) => (
              <path key={d} d={d} pathLength={1} style={{ "--s": i } as CSSProperties} />
            ))}
          </svg>
        ) : (
          <svg className="vfy-square" viewBox="0 0 28 28" width="28" height="28" aria-hidden="true" focusable="false">
            {outcome.kind === "match" ? (
              <rect className="vfy-fill" width="28" height="28" fill="currentColor" />
            ) : (
              <path
                className="vfy-hollow"
                d="M1 1H27V27H1Z"
                pathLength={1}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              />
            )}
          </svg>
        )}
        {{ match: "Match", mismatch: "Mismatch", unanchored: "Not anchored" }[outcome.kind]}
      </h2>
      {outcome.kind === "match" && (
        <p className="vfy-verdict-line">
          This is the text fingerprinted on {blockTimeWords(outcome.blockTime)}.
        </p>
      )}
      {outcome.kind === "mismatch" && (
        <>
          <p className="vfy-verdict-line">
            The fingerprints differ. Any change to the text, even one character or a space, gives a completely
            different fingerprint.
          </p>
          <p className="vfy-next">
            <TrackedCopyLink slug={outcome.slug} versionNo={outcome.versionNo} />
            {outcome.source === "upload" && (
              <span className="vfy-next-why">Compare it with your file to find the difference.</span>
            )}
          </p>
        </>
      )}
      {outcome.kind === "unanchored" && (
        <p className="vfy-verdict-line">
          No fingerprint is recorded for version {outcome.versionNo} yet, so there is nothing to compare.
        </p>
      )}
    </div>
  );
}

function Facts({ outcome, config }: { outcome: Outcome; config: Config }) {
  const record = compared(outcome) ? outcome : null;
  const tx = outcome.kind !== "unreachable" ? outcome.anchorTx : null;
  // A local test chain (Hardhat) has no block explorer: no Etherscan links, the words instead.
  const local = isLocalChain(config.chainId);
  const contractUrl = explorerUrl(config, "address", config.contractAddress);
  const txUrl = tx ? explorerUrl(config, "tx", tx) : null;
  const localWords = local && <span className="vfy-local">local test chain</span>;
  const value = (hex: string | undefined, none: string) =>
    hex ? <dd className="vfy-mono">{hex.replace(/^0x/i, "")}</dd> : <dd className="vfy-none">{none}</dd>;
  return (
    <dl className="vfy-facts">
      {/* With the contract unreachable nothing is known about the record, so only the contract is listed. */}
      {outcome.kind !== "unreachable" && (
        <>
          <div>
            <dt>Document hash</dt>
            {value(record?.recorded, "None recorded")}
          </div>
          <div>
            <dt>Clause root</dt>
            {value(record?.clauseRoot, "None recorded")}
          </div>
          <div>
            <dt>Block time</dt>
            {record ? <dd className="vfy-mono">{blockTimeWords(record.blockTime, true)}</dd> : <dd className="vfy-none">Not anchored</dd>}
          </div>
        </>
      )}
      <div>
        <dt>Contract</dt>
        <dd className="vfy-links">
          <span className="vfy-mono" translate="no">
            {shortHex(config.contractAddress)}
          </span>
          <CopyButton text={config.contractAddress} what="contract address" />
          {contractUrl ? (
            <a className="vfy-ext" href={contractUrl} target="_blank" rel="noreferrer">
              Etherscan
              <ExternalArrow />
              <span className="sr-only"> (contract, opens in a new tab)</span>
            </a>
          ) : (
            localWords
          )}
        </dd>
      </div>
      {tx && (
        <div>
          <dt>Transaction</dt>
          <dd className="vfy-links">
            {txUrl ? (
              <a className="vfy-ext vfy-mono" href={txUrl} target="_blank" rel="noreferrer" translate="no">
                {shortHex(tx)}
                <ExternalArrow />
                <span className="sr-only"> (transaction on Etherscan, opens in a new tab)</span>
              </a>
            ) : (
              <span className="vfy-mono" translate="no">
                {shortHex(tx)}
              </span>
            )}
            <CopyButton text={tx} what="transaction hash" />
            {!txUrl && localWords}
          </dd>
        </div>
      )}
    </dl>
  );
}

/** The version's strip with an end-cap (the whole text is what is fingerprinted) and what it is. */
function VersionStrip({ slug, row }: { slug: string; row: Timeline }) {
  const cache = useTrailCache(slug);
  const { details, comparisons, needDetail, needComparison } = cache;
  const prev = row.previousVersionNo;
  useEffect(() => {
    if (!details.has(row.versionNo)) needDetail(row.versionNo);
    if (prev != null && !comparisons.has(`${prev}-${row.versionNo}`)) needComparison(prev, row.versionNo);
  }, [details, comparisons, needDetail, needComparison, row.versionNo, prev]);
  const detail = details.get(row.versionNo);
  const comparison = prev != null ? comparisons.get(`${prev}-${row.versionNo}`) : undefined;
  const ready = isLoaded(detail) && (prev == null || comparison !== undefined);
  const clauses = useMemo(
    () => (isLoaded(detail) ? alignRow(detail.clauses, isLoaded(comparison) ? changeInfo(comparison.changes) : new Map()) : []),
    [detail, comparison],
  );
  return (
    <div className="vfy-doc">
      <p className="vfy-doc-meta">
        <span className="vfy-doc-name">{documentName(row.sourceUrl)}</span>
        <span>
          {formatDate(row.capturedAt)} <span className="vfy-vno">v{row.versionNo}</span>
        </span>
        {isLoaded(detail) && <span className="vfy-doc-size">{plural(detail.clauses.length, "clause")}</span>}
      </p>
      <div className="vfy-doc-strip" aria-hidden="true">
        {ready ? (
          <Strip clauses={clauses} longestChars={docLength(clauses)} endCap />
        ) : (
          <div className="tr-loading">
            <span>{detail instanceof Error ? "Clauses could not load" : "Reading clauses…"}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function VerifyPage({ config }: { config?: Config }) {
  useTitle("Verify");
  const [params, setParams] = useSearchParams();
  const slug = params.get("service") || "";
  const no = params.get("version") || "";
  const services = useLoad(() => api.services(), []);
  const service = useLoad(() => (slug ? api.service(slug) : Promise.resolve(null)), [slug]);
  const versions = useMemo(
    () =>
      ((service.data?.slug === slug ? service.data?.timeline : undefined) ?? [])
        .filter((v) => published(v.status))
        .reverse(),
    [service.data, slug],
  );
  const [source, setSource] = useState<Source>("tracked");
  const [file, setFile] = useState<File | null>(null);
  const [outcome, setOutcome] = useState<Outcome>();
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [stage, setStage] = useState<"" | "text" | "file" | "chain">("");
  const generation = useRef(0);
  const resultRef = useRef<HTMLElement>(null);

  // Any change to the inputs drops the result: it no longer describes what is on screen.
  useEffect(() => {
    generation.current++;
    setOutcome(undefined);
    setError("");
    setFormError("");
    setStage("");
  }, [slug, no, source, file]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );

  // Choosing an app picks its newest published version (the common case); the list can change it.
  useEffect(() => {
    if (slug && !no && versions.length) setParams({ service: slug, version: String(versions[0].versionNo) }, { replace: true });
  }, [slug, no, versions, setParams]);

  const row = versions.find((v) => String(v.versionNo) === no);
  const selectedService = services.data?.find((s) => s.slug === slug);
  const multiDoc = new Set(versions.map((v) => v.sourceUrl)).size > 1;
  const chain = chainName(config?.chainId);
  const busy = stage !== "";

  const appOptions = (services.data ?? []).map((s) => ({
    id: s.slug,
    label: s.versionCount > 0 ? s.name : `${s.name}: nothing published yet`,
    isDisabled: s.versionCount < 1 && s.slug !== slug,
  }));
  const versionOptions = versions.map((v) => ({
    id: String(v.versionNo),
    label: versionOptionLabel(v, multiDoc ? documentName(v.sourceUrl) : undefined),
  }));
  // Published but not on chain yet: said as soon as it is chosen, and the reason Verify is off. The demo
  // lets the presenter run the check anyway, to show that the contract holds no record for it.
  const note = row ? anchorNote(row) : null;
  const blocked = isDemo ? null : note;
  const versionReason = !slug
    ? "Choose an app first."
    : service.loading
      ? "Loading its published versions…"
      : service.error
        ? ""
        : versions.length === 0
          ? `${selectedService?.name ?? slug} has no published version yet.`
          : "";

  async function run(retryOnly = false) {
    if (!config) return setFormError("ClauseTrail settings are still loading. Wait a moment, then verify again.");
    const current = ++generation.current;
    setError("");
    setFormError("");
    if (!retryOnly) setOutcome(undefined);
    let step: "record" | "text" | "file" | "chain" = "record";
    try {
      let computed = outcome?.computed ?? "";
      const metadata = await api.verify(slug, Number(no));
      if (!retryOnly || !computed) {
        step = source === "tracked" ? "text" : "file";
        setStage(step);
        const text = source === "tracked" ? await api.text(slug, Number(no)) : (await api.normalise(file as File)).text;
        computed = await sha256(text);
      }
      step = "chain";
      setStage("chain");
      const base = { slug, versionNo: Number(no), source, computed };
      try {
        // ethers is only needed here, so it loads on the first verification instead of with the app.
        const { readAnchor } = await import("../lib/chain");
        const anchor = await readAnchor(config, metadata.serviceId, Number(no));
        if (current !== generation.current) return;
        setOutcome({
          ...base,
          kind: verdictOf(anchor.blockTime, computed, anchor.docHash),
          recorded: anchor.docHash,
          clauseRoot: anchor.clauseRoot,
          blockTime: anchor.blockTime,
          anchorTx: metadata.anchorTx,
        });
      } catch (err) {
        if (current !== generation.current) return;
        setOutcome({ ...base, kind: "unreachable", detail: errorMessage(err) });
      }
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ block: "nearest" }));
    } catch (err) {
      if (current !== generation.current) return;
      const detail = errorMessage(err);
      setError(
        {
          record: `ClauseTrail has no record for this version (${detail}). Choose another published version.`,
          text: `The tracked copy could not be downloaded (${detail}). Try again, or upload your own copy.`,
          file: `The file could not be read (${detail}). Upload a UTF-8 .txt or .html copy of the policy.`,
          chain: `The record could not be read (${detail}).`,
        }[step],
      );
    } finally {
      if (current === generation.current) setStage("");
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const invalid = (message: string, selector: string) => {
      setFormError(message);
      document.querySelector<HTMLElement>(selector)?.focus();
    };
    if (!slug) return invalid("Choose an app first.", ".vfy-app .ui-select-trigger");
    if (!row) return invalid("Choose a published version of this app.", ".vfy-version .ui-select-trigger");
    if (blocked) return;
    if (source === "upload" && !file)
      return invalid("Drop or choose a .txt or .html file to check, or use the tracked copy.", ".vfy-file .ui-drop-choose");
    void run();
  }

  const stageWords = {
    "": "",
    text: "Computing the fingerprint of the tracked copy in this browser…",
    file: "Reading your file and computing its fingerprint in this browser…",
    chain: `Reading the record on ${chain}…`,
  }[stage];
  const announce = busy
    ? stageWords
    : outcome
      ? outcome.kind === "unreachable"
        ? "Could not reach Ethereum. No verdict."
        : `${{ match: "Match", mismatch: "Mismatch", unanchored: "Not anchored" }[outcome.kind]}.`
      : "";

  const badVersion = no && !service.loading && service.data && !row;

  return (
    <div className="frame vfy">
      <h1 className="vfy-title">Verify a version</h1>
      <form className="vfy-form" onSubmit={submit} noValidate>
        <div className="vfy-pick">
          <Select
            className="vfy-app"
            label="App"
            placeholder={services.loading ? "Loading apps…" : "Choose an app"}
            options={appOptions}
            value={slug || null}
            onChange={(value) => setParams({ service: value }, { replace: true })}
            isDisabled={services.loading && !services.data}
          />
          <Select
            className="vfy-version"
            label="Published version"
            placeholder="Choose a version"
            options={versionOptions}
            value={row ? no : null}
            onChange={(value) => setParams({ service: slug, version: value }, { replace: true })}
            isDisabled={Boolean(versionReason)}
            hint={versionReason || undefined}
            describedBy={note ? "vfy-anchor-note" : undefined}
          />
        </div>
        <ErrorLine
          message={
            services.error || service.error
              ? `The apps could not load (${services.error || service.error}). Reload the page to try again.`
              : badVersion
                ? `Version ${no} is not a published version of ${selectedService?.name ?? slug}. Choose one from the list.`
                : undefined
          }
        />
        {row && (
          <p className="vfy-download">
            <TrackedCopyLink slug={slug} versionNo={row.versionNo} />
          </p>
        )}
        <SegmentedChoice
          className="vfy-source"
          label="Text to check"
          options={SOURCES}
          value={source}
          onChange={(value) => setSource(value as Source)}
        />
        {source === "upload" && <FileDrop className="vfy-file" label="Your copy of the policy" file={file} onFile={setFile} />}
        <div className="vfy-submit">
          <Button
            type="submit"
            variant="primary"
            isLoading={busy}
            loadingLabel="Verifying…"
            disabledReason={blocked ?? undefined}
            reasonId="vfy-anchor-note"
          >
            Verify this version
          </Button>
          {note && !blocked && (
            <p className="vfy-submit-hint" id="vfy-anchor-note">This version is not on Ethereum yet; verifying it shows that the contract holds no record for it.</p>
          )}
          {!note && (
            <p className="vfy-submit-hint">
              Your browser computes the fingerprint and reads the record from contract{" "}
              <span className="vfy-mono" translate="no">
                {config ? shortHex(config.contractAddress) : "…"}
              </span>{" "}
              on {chain}.
            </p>
          )}
        </div>
        {busy && (
          <div className="vfy-busy">
            <ProgressLine label={stageWords} />
            <p className="vfy-stage" aria-hidden="true">
              {stageWords}
            </p>
          </div>
        )}
        <ErrorLine message={formError || error} />
      </form>
      <p className="sr-only" role="status">
        {announce}
      </p>

      {row && (outcome || busy) && (
        <section className="vfy-result" ref={resultRef} aria-labelledby={outcome ? "vfy-verdict" : undefined} aria-busy={busy || undefined}>
          <VersionStrip slug={slug} row={row} />
          {outcome && config && (
            <div key={`${outcome.computed}-${outcome.kind}`} className="vfy-outcome" data-kind={outcome.kind}>
              <HashLines outcome={outcome} chain={chain} />
              <VerdictBlock outcome={outcome} onRetry={() => void run(true)} retrying={busy} />
              <Facts outcome={outcome} config={config} />
            </div>
          )}
        </section>
      )}

      {!slug && !outcome && (
        <p className="vfy-foot">
          Every published version on an app’s page has a Verify link that fills this in. <Link to="/">Find an app</Link>
        </p>
      )}
    </div>
  );
}
