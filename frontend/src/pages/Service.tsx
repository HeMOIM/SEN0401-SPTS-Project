import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, apiUrl, type Timeline } from "../lib/api";
import { documentName, formatDate, published } from "../lib/helpers";
import {
  Badge,
  Chips,
  ClausePair,
  ErrorNotice,
  Loading,
  useLoad,
} from "../components";
function Compare({ slug, versions }: { slug: string; versions: Timeline[] }) {
  const [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const fromVersion = versions.find((v) => String(v.versionNo) === from);
  const available = versions.filter(
    (v) =>
      v.sourceUrl === fromVersion?.sourceUrl && String(v.versionNo) !== from,
  );
  const result = useLoad(
    async () =>
      from && to ? api.compare(slug, Number(from), Number(to)) : null,
    [slug, from, to],
  );
  return (
    <section className="card">
      <p className="eyebrow">For privacy researchers</p>
      <h2>Compare versions</h2>
      <div className="two-col">
        <label>
          From
          <select
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setTo("");
            }}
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
        <label>
          To
          <select
            value={to}
            disabled={!from}
            onChange={(e) => setTo(e.target.value)}
          >
            <option value="">Choose the same document</option>
            {available.map((v) => (
              <option key={v.versionNo} value={v.versionNo}>
                v{v.versionNo} · {formatDate(v.capturedAt)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted">
        Only versions of the same source document can be compared.
      </p>
      <ErrorNotice message={result.error} />
      {from && to && result.loading && <Loading />}
      {result.data && (
        <>
          <a
            className="button secondary"
            download
            href={apiUrl(
              `/services/${encodeURIComponent(slug)}/compare.ttl?from=${from}&to=${to}`,
            )}
          >
            Export Turtle ↓
          </a>
          {result.data.categories.length === 0 && (
            <p>No changes between these versions.</p>
          )}
          {result.data.categories.map((category) => (
            <div className="comparison-category" key={category.id}>
              <h3>
                {category.label} <small>{category.kindLabel}</small>
              </h3>
              {category.changes.map((change, i) => (
                <article className="change" key={`${change.concept}-${i}`}>
                  <Badge>{change.changeType}</Badge>{" "}
                  <span>{change.conceptLabel}</span>
                  <ClausePair
                    oldClause={change.oldClause}
                    newClause={change.newClause}
                  />
                </article>
              ))}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
export default function ServicePage() {
  const { slug = "" } = useParams(),
    navigate = useNavigate();
  const result = useLoad(() => api.service(slug), [slug]);
  const [question, setQuestion] = useState(""),
    [since, setSince] = useState("");
  if (result.loading) return <Loading />;
  if (!result.data) return <ErrorNotice message={result.error} />;
  const service = result.data;
  return (
    <>
      <Link className="back-link" to="/">
        ← All apps
      </Link>
      <header className="page-intro">
        <p className="eyebrow">{service.category}</p>
        <h1>{service.name}</h1>
        <div className="actions">
          {service.policyUrls.map((url) => (
            <a key={url} href={url} target="_blank" rel="noreferrer">
              {documentName(url)} ↗
            </a>
          ))}
        </div>
      </header>
      <section className="card ask-panel">
        <h2>What changed about your data?</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const params = new URLSearchParams({ q: question.trim() });
            if (since) params.set("since", since);
            navigate(`/service/${slug}/answer?${params}`);
          }}
        >
          <label htmlFor="question">Your question</label>
          <textarea
            id="question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            required
            placeholder="What changed about my location data?"
          />
          <div className="actions">
            <label>
              Since (optional)
              <input
                type="date"
                value={since}
                onChange={(e) => setSince(e.target.value)}
              />
            </label>
            <button disabled={!question.trim()}>Ask →</button>
          </div>
        </form>
      </section>
      <section>
        <h2>Version timeline</h2>
        <ol className="timeline">
          {service.timeline.map((version) => (
            <li key={version.versionNo}>
              <article className="card">
                <div className="section-heading">
                  <h3>Version {version.versionNo}</h3>
                  <Badge>{version.status}</Badge>
                </div>
                <p className="muted">
                  {formatDate(version.capturedAt)} ·{" "}
                  {documentName(version.sourceUrl)}
                </p>
                {version.changedCategories?.length ? (
                  <Chips items={version.changedCategories} />
                ) : (
                  <span className="chip">first capture</span>
                )}
                <div className="actions">
                  {version.anchorUrl && (
                    <>
                      <a
                        href={version.anchorUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        ✓ Verified on Ethereum ↗
                      </a>
                      <Link
                        to={`/verify?service=${slug}&version=${version.versionNo}`}
                      >
                        Verify →
                      </Link>
                    </>
                  )}
                </div>
              </article>
            </li>
          ))}
        </ol>
        {service.timeline.length === 0 && <p>No published versions yet.</p>}
      </section>
      <Compare
        key={slug}
        slug={slug}
        versions={service.timeline.filter((v) => published(v.status))}
      />
    </>
  );
}
