import { Link, useParams, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { formatDate, splitCitations } from "../lib/helpers";
import {
  Badge,
  Chips,
  ClausePair,
  ErrorNotice,
  Loading,
  useLoad,
} from "../components";
export default function AnswerPage() {
  const { slug = "" } = useParams();
  const [params] = useSearchParams();
  const question = params.get("q") || "",
    since = params.get("since") || "";
  const result = useLoad(
    () =>
      question.trim()
        ? api.ask(slug, question, since)
        : Promise.reject(new Error("Enter a question on the service page.")),
    [slug, question, since],
  );
  const answer = result.data;
  return (
    <>
      <Link to={`/service/${slug}`} className="back-link">
        ← Back to service
      </Link>
      <header className="page-intro">
        <p className="eyebrow">{answer?.serviceName || slug} · Policy Q&A</p>
        <h1>{question || "Your answer"}</h1>
        {since && <p>Changes since {formatDate(since)}</p>}
      </header>
      <ErrorNotice message={result.error} />
      {result.loading && <Loading />}
      {answer && (
        <>
          <section className="card answer-panel" aria-live="polite">
            <h2>
              {answer.supported
                ? "What the clauses say"
                : "No supported change found"}
            </h2>
            {answer.supported &&
              (answer.sentences.length
                ? answer.sentences
                : [{ text: answer.answer, citations: [] }]
              ).map((sentence, i) => (
                <p key={i}>
                  {splitCitations(sentence.text).map((part, j) =>
                    part.type === "text" ? (
                      <span key={j}>{part.text}</span>
                    ) : (
                      <a
                        className="citation"
                        key={j}
                        href={`#change-${part.id}`}
                      >
                        {part.id}
                      </a>
                    ),
                  )}
                  {sentence.citations
                    .filter((id) => !sentence.text.includes(`[${id}]`))
                    .map((id) => (
                      <a className="citation" key={id} href={`#change-${id}`}>
                        {id}
                      </a>
                    ))}
                </p>
              ))}
          </section>
          <section>
            <h2>Clause evidence</h2>
            <ul className="evidence-list">
              {answer.changes.map((change, i) => (
                <li
                  id={`change-${change.citation}`}
                  className="card"
                  key={`${change.citation}-${i}`}
                >
                  <div className="section-heading">
                    <div>
                      <Badge>{change.changeType}</Badge>{" "}
                      <code>{change.citation}</code>
                    </div>
                    <Chips items={change.concepts} />
                  </div>
                  <ClausePair
                    oldClause={change.oldClause}
                    newClause={change.newClause}
                  />
                </li>
              ))}
            </ul>
            {answer.changes.length === 0 && (
              <p>No stored changes support this question.</p>
            )}
          </section>
          <section>
            <h2>Version records</h2>
            <div className="stack">
              {answer.versions.map((version) => (
                <div className="card" key={version.versionNo}>
                  <strong>Version {version.versionNo}</strong>
                  {version.anchorUrl ? (
                    <>
                      <p>
                        <a
                          href={version.anchorUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="verified"
                        >
                          ✓ Verified on Ethereum ↗
                        </a>
                      </p>
                      <p className="muted">
                        Block time: {formatDate(version.blockTime, true)}
                      </p>
                    </>
                  ) : (
                    <p>
                      <Badge>anchor pending</Badge>
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
          <aside className="notice disclaimer">{answer.disclaimer}</aside>
        </>
      )}
    </>
  );
}
