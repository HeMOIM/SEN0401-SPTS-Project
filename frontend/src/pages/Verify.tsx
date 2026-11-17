import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, type Config } from "../lib/api";
import {
  documentName,
  errorMessage,
  firstDifference,
  formatBlockTime,
  formatDate,
  hashesEqual,
  normaliseHash,
  published,
  sha256,
} from "../lib/helpers";
import { ErrorNotice, ExternalLink, Page, Spinner, useLoad } from "../components/ui";
import { DropZone } from "../components/DropZone";
import { Seal } from "../components/Seal";

interface VerificationResult {
  service: string;
  versionNo: number;
  computed: string;
  chainHash: string;
  clauseRoot: string;
  blockTime: bigint;
  anchorTx: string | null;
  source: "tracked" | "upload";
}
type Verdict = "match" | "mismatch" | "unanchored";

const CHUNK = 32;

/** Both hashes stacked, recomputed above on-chain, aligned character by character. */
function HashCompare({ computed, chain }: { computed: string; chain: string }) {
  const left = normaliseHash(computed),
    right = normaliseHash(chain);
  const first = firstDifference(left, right);
  const blocks = Array.from({ length: Math.ceil(Math.max(left.length, right.length) / CHUNK) }, (_, b) => b);
  const row = (hash: string, block: number) =>
    Array.from(hash.slice(block * CHUNK, block * CHUNK + CHUNK), (char, k) => {
      const i = block * CHUNK + k;
      return (
        <span
          key={i}
          className="ch"
          data-same={left[i] === right[i] || undefined}
          data-first={i === first || undefined}
          style={{ "--i": i } as CSSProperties}
        >
          {char}
        </span>
      );
    });
  return (
    <div className="hash-compare">
      <div className="hash-blocks" aria-hidden="true">
        {blocks.map((block) => (
          <div className="hash-block" key={block}>
            <span className="hash-label">Recomputed</span>
            <span className="hash-row">{row(left, block)}</span>
            <span className="hash-label">On chain</span>
            <span className="hash-row">{row(right, block)}</span>
          </div>
        ))}
      </div>
      <dl className="sr-only">
        <dt>Recomputed SHA-256</dt>
        <dd>{left}</dd>
        <dt>On-chain document hash</dt>
        <dd>{right}</dd>
      </dl>
    </div>
  );
}

function describe(result: VerificationResult) {
  const verdict: Verdict =
    result.blockTime === 0n
      ? "unanchored"
      : hashesEqual(result.computed, result.chainHash)
        ? "match"
        : "mismatch";
  const first = firstDifference(result.computed, result.chainHash);
  const text = result.source === "tracked" ? "tracked copy" : "file you uploaded";
  const title = { match: "Match", mismatch: "Mismatch", unanchored: "Not anchored on chain" }[verdict];
  const explanation = {
    match: `The ${text} has exactly the fingerprint anchored on Ethereum, so it is the text of version ${result.versionNo}.`,
    mismatch: `The fingerprints first differ at character ${first + 1} of 64, so the ${text} is not the anchored text of version ${result.versionNo}.`,
    unanchored: `The contract holds no fingerprint for version ${result.versionNo} yet, so there is nothing to compare. Try again after it is anchored.`,
  }[verdict];
  return { verdict, title, explanation };
}

function VerifyResult({ result, config }: { result: VerificationResult; config: Config }) {
  const { verdict, title, explanation } = describe(result);
  return (
    <section
      className="sheet result"
      data-verdict={verdict}
      aria-labelledby="result-title"
      key={`${result.computed}-${result.versionNo}`}
    >
      <div className="verdict">
        <Seal kind={verdict} size={56} className="stamp" />
        <div className="verdict-text">
          <h2 id="result-title" className="verdict-title">
            {title}
          </h2>
          <p className="verdict-time tabular">
            {verdict === "unanchored"
              ? "No block time"
              : `Anchored ${formatBlockTime(result.blockTime)}`}
          </p>
        </div>
      </div>
      <p className="verdict-explain">{explanation}</p>
      {verdict !== "unanchored" && <HashCompare computed={result.computed} chain={result.chainHash} />}
      <dl className="facts facts-wide">
        {verdict === "unanchored" && (
          <div>
            <dt>Recomputed SHA-256</dt>
            <dd>
              <code translate="no">{result.computed}</code>
            </dd>
          </div>
        )}
        <div>
          <dt>Clause root</dt>
          <dd>
            <code translate="no">{verdict === "unanchored" ? "Not anchored on chain" : normaliseHash(result.clauseRoot)}</code>
          </dd>
        </div>
        <div>
          <dt>Block time (UTC)</dt>
          <dd className="tabular">
            {verdict === "unanchored" ? "Not anchored on chain" : formatBlockTime(result.blockTime)}
          </dd>
        </div>
        <div>
          <dt>Contract</dt>
          <dd>
            <ExternalLink href={`${config.etherscanBaseUrl}/address/${config.contractAddress}`} className="mono">
              {config.contractAddress}
            </ExternalLink>
          </dd>
        </div>
        {result.anchorTx && (
          <div>
            <dt>Anchor transaction</dt>
            <dd>
              <ExternalLink href={`${config.etherscanBaseUrl}/tx/${result.anchorTx}`} className="mono">
                {result.anchorTx}
              </ExternalLink>
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}

export default function VerifyPage({ config }: { config?: Config }) {
  const [params, setParams] = useSearchParams();
  const slug = params.get("service") || "",
    no = params.get("version") || "";
  const services = useLoad(() => api.services(), []);
  const service = useLoad(() => (slug ? api.service(slug) : Promise.resolve(null)), [slug]);
  const versions =
    (service.data?.slug === slug ? service.data?.timeline : undefined)?.filter((v) =>
      published(v.status),
    ) || [];
  const [source, setSource] = useState<"tracked" | "upload">("tracked"),
    [file, setFile] = useState<File | null>(null),
    [fileError, setFileError] = useState("");
  const [result, setResult] = useState<VerificationResult>(),
    [error, setError] = useState(""),
    [formError, setFormError] = useState(""),
    [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    generation.current++;
    setResult(undefined);
    setError("");
    setFormError("");
    setBusy(false);
  }, [slug, no, source, file]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const validVersion = versions.some((v) => String(v.versionNo) === no);
  const selectedService = services.data?.find((s) => s.slug === slug);

  async function verify(event: FormEvent) {
    event.preventDefault();
    const invalid = (message: string, field: string) => {
      setFormError(message);
      document.getElementById(field)?.focus();
    };
    if (!slug) return invalid("Choose a service first.", "verify-service");
    if (!validVersion) return invalid("Choose a published version of this service.", "verify-version");
    if (source === "upload" && !file)
      return invalid(
        "Choose or drop a .txt or .html file to check, or use the tracked copy.",
        "policy-file",
      );
    if (!config)
      return setFormError("ClauseTrail settings are still loading. Wait a moment, then verify again.");
    const current = ++generation.current;
    setBusy(true);
    setError("");
    setFormError("");
    setResult(undefined);
    let stage: "record" | "text" | "file" | "chain" = "record";
    try {
      const metadata = await api.verify(slug, Number(no));
      stage = source === "tracked" ? "text" : "file";
      const text =
        source === "tracked"
          ? await api.text(slug, Number(no))
          : (await api.normalise(file as File)).text;
      const computed = await sha256(text);
      stage = "chain";
      // ethers is only needed here, so it loads on the first verification instead of with the app.
      const { readAnchor } = await import("../lib/chain");
      const anchor = await readAnchor(config, metadata.serviceId, Number(no));
      if (current !== generation.current) return;
      setResult({
        service: slug,
        versionNo: Number(no),
        computed,
        chainHash: anchor.docHash,
        clauseRoot: anchor.clauseRoot,
        blockTime: anchor.blockTime,
        anchorTx: metadata.anchorTx,
        source,
      });
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ block: "nearest" }));
    } catch (err) {
      if (current !== generation.current) return;
      const detail = errorMessage(err);
      setError(
        {
          record: `ClauseTrail has no record for this version (${detail}). Choose another published version.`,
          text: `The tracked copy could not be downloaded (${detail}). Try again, or upload your own copy.`,
          file: `The file could not be read (${detail}). Upload a UTF-8 .txt or .html copy of the policy.`,
          chain: `The anchor could not be read from Ethereum (${detail}). Check your connection to ${config.publicRpcUrl}, then verify again.`,
        }[stage],
      );
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }

  return (
    <Page title="Verify">
      <header className="page-head">
        <h1>Verify a policy version</h1>
        <p className="lede">
          Your browser hashes the policy text and reads the fingerprint straight from the PolicyAnchor
          contract on Ethereum, so the check does not depend on trusting ClauseTrail.
        </p>
      </header>
      <form className="sheet instrument" onSubmit={verify} noValidate aria-describedby="instrument-error">
        <div className="instrument-pick">
          <div className="field">
            <label className="field-label" htmlFor="verify-service">
              Service
            </label>
            <select
              id="verify-service"
              name="service"
              className="input"
              value={slug}
              onChange={(event) =>
                setParams(event.target.value ? { service: event.target.value } : {}, { replace: true })
              }
            >
              <option value="">{services.loading ? "Loading services…" : "Choose a service"}</option>
              {services.data?.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="verify-version">
              Published version
            </label>
            <select
              id="verify-version"
              name="version"
              className="input"
              value={validVersion ? no : ""}
              disabled={!slug || service.loading}
              onChange={(event) =>
                setParams({ service: slug, version: event.target.value }, { replace: true })
              }
            >
              <option value="">
                {!slug ? "Choose a service first" : service.loading ? "Loading versions…" : "Choose a version"}
              </option>
              {versions.map((v) => (
                <option key={v.versionNo} value={v.versionNo}>
                  Version {v.versionNo}
                  {new Set(versions.map((x) => x.sourceUrl)).size > 1 ? `, ${documentName(v.sourceUrl)}` : ""},{" "}
                  {formatDate(v.capturedAt)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <ErrorNotice
          message={
            services.error || service.error
              ? `Services could not load (${services.error || service.error}). Reload the page to try again.`
              : no && !service.loading && service.data && !validVersion
                ? `Version ${no} is not a published version of ${selectedService?.name ?? slug}. Choose one from the list.`
                : undefined
          }
        />
        <fieldset className="source">
          <legend className="field-label">Text to check</legend>
          <div className="source-options">
            <label className="choice">
              <input
                type="radio"
                name="source"
                value="tracked"
                checked={source === "tracked"}
                onChange={() => setSource("tracked")}
              />
              <span className="choice-text">
                <span className="choice-title">Tracked copy</span>
                <span className="choice-hint">The text ClauseTrail captured for this version</span>
              </span>
            </label>
            <label className="choice">
              <input
                type="radio"
                name="source"
                value="upload"
                checked={source === "upload"}
                onChange={() => setSource("upload")}
              />
              <span className="choice-text">
                <span className="choice-title">Your own file</span>
                <span className="choice-hint">A .txt or .html copy you saved</span>
              </span>
            </label>
          </div>
        </fieldset>
        {source === "upload" && (
          <>
            <DropZone
              id="policy-file"
              name="file"
              label="Policy file"
              file={file}
              invalid={Boolean(fileError)}
              describedBy={fileError ? "file-error" : undefined}
              onFile={(picked, problem) => {
                setFile(picked);
                setFileError(problem ?? "");
              }}
            />
            <ErrorNotice id="file-error" message={fileError} />
          </>
        )}
        <div className="instrument-submit">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? (
              <>
                <Spinner /> Verifying…
              </>
            ) : (
              "Verify this version"
            )}
          </button>
          {selectedService && validVersion && (
            <p className="muted small">
              Checks {selectedService.name} version {no} against contract{" "}
              <code translate="no">{config ? `${config.contractAddress.slice(0, 10)}…` : "…"}</code>
            </p>
          )}
        </div>
        <ErrorNotice id="instrument-error" message={formError || error} />
      </form>
      <p className="sr-only" role="status">
        {busy
          ? "Verifying…"
          : result
            ? `${describe(result).title}. ${describe(result).explanation}`
            : ""}
      </p>
      <div ref={resultRef} className="result-slot">
        {result && config && <VerifyResult result={result} config={config} />}
      </div>
      {!result && !busy && (
        <p className="muted small verify-foot">
          Looking for a version to check? Open an app from <Link to="/">search</Link> and choose
          Verify in its revision history.
        </p>
      )}
    </Page>
  );
}
