import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { readAnchor } from "../lib/chain";
import { api, type Config } from "../lib/api";
import {
  documentName,
  errorMessage,
  formatDate,
  hashesEqual,
  published,
  sha256,
} from "../lib/helpers";
import { ErrorNotice, Loading, useLoad } from "../components";
interface VerificationResult {
  computed: string;
  chainHash: string;
  clauseRoot: string;
  blockTime: bigint;
  anchorTx: string | null;
}
export default function VerifyPage({ config }: { config?: Config }) {
  const [params, setParams] = useSearchParams();
  const slug = params.get("service") || "",
    no = params.get("version") || "";
  const services = useLoad(() => api.services(), []);
  const service = useLoad(
    () => (slug ? api.service(slug) : Promise.resolve(null)),
    [slug],
  );
  const versions =
    service.data?.timeline.filter((v) => published(v.status)) || [];
  const [source, setSource] = useState("tracked"),
    [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<VerificationResult>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setResult(undefined);
    setError("");
    setBusy(false);
  }, [slug, no, source, file]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const validVersion = versions.some((v) => String(v.versionNo) === no);
  async function verify() {
    if (!config || !slug || !validVersion) return;
    const current = ++generation.current;
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      const metadata = await api.verify(slug, Number(no));
      const text =
        source === "tracked"
          ? await api.text(slug, Number(no))
          : file
            ? (await api.normalise(file)).text
            : "";
      if (source === "upload" && !file)
        throw new Error("Choose a .txt or .html file.");
      const computed = await sha256(text);
      const anchor = await readAnchor(config, metadata.serviceId, Number(no));
      if (current === generation.current)
        setResult({
          computed,
          chainHash: anchor.docHash,
          clauseRoot: anchor.clauseRoot,
          blockTime: anchor.blockTime,
          anchorTx: metadata.anchorTx,
        });
    } catch (err) {
      if (current === generation.current)
        setError(
          `Verification could not complete. Check the file and RPC connection. ${errorMessage(err)}`,
        );
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }
  return (
    <>
      <header className="page-intro">
        <p className="eyebrow">Independent evidence</p>
        <h1>Verify a policy record.</h1>
        <p>
          Your browser hashes the text and reads the fingerprint directly from
          Ethereum.
        </p>
      </header>
      <section className="card">
        <h2>Choose a version</h2>
        <ErrorNotice message={services.error || service.error} />
        {services.loading && <Loading />}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
        >
          <div className="two-col">
            <label>
              Service
              <select
                value={slug}
                onChange={(e) =>
                  setParams(e.target.value ? { service: e.target.value } : {})
                }
              >
                <option value="">Choose a service</option>
                {services.data?.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Published version
              <select
                value={no}
                disabled={!service.data}
                onChange={(e) =>
                  setParams({ service: slug, version: e.target.value })
                }
              >
                <option value="">Choose a version</option>
                {versions.map((v) => (
                  <option key={v.versionNo} value={v.versionNo}>
                    v{v.versionNo} · {documentName(v.sourceUrl)} ·{" "}
                    {formatDate(v.capturedAt)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {slug && service.loading && <Loading />}
          {no && !service.loading && !validVersion && (
            <p className="notice">Select a published version to verify.</p>
          )}
          <fieldset>
            <legend>Source of the text to check</legend>
            <label className="radio">
              <input
                type="radio"
                name="source"
                value="tracked"
                checked={source === "tracked"}
                onChange={() => setSource("tracked")}
              />
              Use the tracked copy
            </label>
            <label className="radio">
              <input
                type="radio"
                name="source"
                value="upload"
                checked={source === "upload"}
                onChange={() => setSource("upload")}
              />
              Upload a file
            </label>
          </fieldset>
          {source === "upload" && (
            <label>
              Policy file (.txt or .html)
              <input
                type="file"
                accept=".txt,.html"
                required
                onChange={(e) => {
                  const selected = e.target.files?.[0] || null;
                  setFile(selected);
                }}
              />
            </label>
          )}
          <button
            disabled={
              busy || !config || !validVersion || (source === "upload" && !file)
            }
          >
            {busy ? "Verifying…" : "Verify fingerprint →"}
          </button>
        </form>
        <ErrorNotice message={error} />
      </section>
      {result && config && (
        <section className="card" aria-live="polite">
          <h2
            className={`verification-result ${result.blockTime === 0n ? "" : hashesEqual(result.computed, result.chainHash) ? "match" : "mismatch"}`}
          >
            {result.blockTime === 0n
              ? "Not anchored on chain"
              : hashesEqual(result.computed, result.chainHash)
                ? "✓ Match"
                : "✕ Mismatch"}
          </h2>
          <dl className="hashes">
            <dt>Recomputed SHA-256</dt>
            <dd>
              <code>{result.computed}</code>
            </dd>
            <dt>On-chain document hash</dt>
            <dd>
              <code>{result.chainHash}</code>
            </dd>
            <dt>On-chain clause root</dt>
            <dd>
              <code>{result.clauseRoot}</code>
            </dd>
            <dt>Block time (UTC)</dt>
            <dd>
              {result.blockTime === 0n
                ? "Not anchored on chain"
                : formatDate(
                    new Date(Number(result.blockTime) * 1000).toISOString(),
                    true,
                  )}
            </dd>
            <dt>Contract</dt>
            <dd>
              <a
                href={`${config.etherscanBaseUrl}/address/${config.contractAddress}`}
                target="_blank"
                rel="noreferrer"
              >
                {config.contractAddress} ↗
              </a>
            </dd>
            {result.anchorTx && (
              <>
                <dt>Anchor transaction</dt>
                <dd>
                  <a
                    href={`${config.etherscanBaseUrl}/tx/${result.anchorTx}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {result.anchorTx} ↗
                  </a>
                </dd>
              </>
            )}
          </dl>
        </section>
      )}
    </>
  );
}
