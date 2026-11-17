import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { formatDate } from "../lib/helpers";
import { Chips, ErrorNotice, Loading, useLoad } from "../components";
export default function Home() {
  const [query, setQuery] = useState(""),
    [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(timer);
  }, [query]);
  const services = useLoad(() => api.services(debounced), [debounced]);
  const recent = useLoad(api.recent, []);
  return (
    <>
      <header className="page-intro">
        <p className="eyebrow">Your data. A clearer picture.</p>
        <h1>Keep up with the fine print.</h1>
        <p>
          See what changed in the apps you use, follow the evidence, and verify
          the record.
        </p>
      </header>
      <section aria-labelledby="search-heading">
        <h2 id="search-heading">Find an app</h2>
        <label htmlFor="search">Search by name or category</label>
        <input
          id="search"
          type="search"
          placeholder="Search services…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ErrorNotice message={services.error} />
        {services.loading ? (
          <Loading />
        ) : (
          <div className="service-grid">
            {services.data?.map((service) => (
              <Link
                className="card service-card"
                to={`/service/${service.slug}`}
                key={service.slug}
              >
                <span className="eyebrow">{service.category}</span>
                <h3>
                  {service.name} <span aria-hidden="true">↗</span>
                </h3>
                <p className="muted">
                  {service.versionCount} versions · Latest{" "}
                  {formatDate(service.latestVersion?.capturedAt)}
                </p>
              </Link>
            ))}
            {services.data?.length === 0 && <p>No services found.</p>}
          </div>
        )}
      </section>
      <section>
        <div className="section-heading">
          <h2>Recently changed apps</h2>
          <span className="muted">Latest captures</span>
        </div>
        <ErrorNotice message={recent.error} />
        {recent.loading ? (
          <Loading />
        ) : (
          <ul className="plain-list">
            {recent.data?.map((item) => (
              <li
                className="card recent-row"
                key={`${item.slug}-${item.version.versionNo}`}
              >
                <div>
                  <Link to={`/service/${item.slug}`} className="title-link">
                    {item.name}
                  </Link>
                  <p className="muted">
                    Version {item.version.versionNo} ·{" "}
                    {formatDate(item.version.capturedAt)}
                  </p>
                </div>
                <Chips items={item.version.changedCategories || []} />
              </li>
            ))}
          </ul>
        )}
        {recent.data?.length === 0 && <p>No recent changes.</p>}
      </section>
    </>
  );
}
