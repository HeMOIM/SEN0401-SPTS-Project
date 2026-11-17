import React, { useEffect, useRef } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import "@fontsource-variable/public-sans/wght.css";
import "@fontsource-variable/source-serif-4/opsz.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/pages.css";
import "./styles/motion.css";
import { api } from "./lib/api";
import { isSlashShortcut } from "./lib/keyboard";
import { ErrorNotice, Page, useLoad } from "./components/ui";
import { ToastProvider } from "./components/Toasts";
import Home from "./pages/Home";
import Service from "./pages/Service";
import Answer from "./pages/Answer";
import Verify from "./pages/Verify";
import Review from "./pages/Review";

function NotFound() {
  return (
    <Page title="Page not found">
      <div className="page-head">
        <h1>Page not found</h1>
        <p className="lede">This address does not match a ClauseTrail page.</p>
      </div>
      <Link className="btn btn-secondary" to="/">
        Search tracked apps
      </Link>
    </Page>
  );
}

function App() {
  const config = useLoad(api.config, []);
  const location = useLocation();
  const main = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  // New page: start at the top and move focus to the content so screen readers land there.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  // "/" focuses the page's search or question field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isSlashShortcut(event)) return;
      const target = document.querySelector<HTMLElement>("[data-slash-focus]");
      if (!target) return;
      event.preventDefault();
      target.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const exploring = location.pathname === "/" || location.pathname.startsWith("/service/");
  return (
    <ToastProvider>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="wordmark" translate="no">
            ClauseTrail
          </Link>
          <nav aria-label="Main" className="site-nav">
            <ul>
              <li>
                <NavLink to="/" end className={exploring ? "is-current" : undefined}>
                  Home
                </NavLink>
              </li>
              <li>
                <NavLink to="/verify" className={({ isActive }) => (isActive ? "is-current" : "")}>
                  Verify
                </NavLink>
              </li>
              <li>
                <NavLink to="/review" className={({ isActive }) => (isActive ? "is-current" : "")}>
                  Review
                </NavLink>
              </li>
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" ref={main} tabIndex={-1}>
        {config.error && (
          <ErrorNotice
            message={`ClauseTrail could not load its settings (${config.error}). Check that the API is running, then reload the page.`}
          />
        )}
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/service/:slug" element={<Service />} />
          <Route path="/service/:slug/answer" element={<Answer />} />
          <Route path="/verify" element={<Verify config={config.data} />} />
          <Route path="/review" element={<Review />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      {/* The Answer page carries the disclaimer as its own banner, so the footer stays quiet there. */}
      {!location.pathname.endsWith("/answer") && (
        <footer className="site-footer">
          <p className="site-footer-inner">
            {config.data?.disclaimer ||
              "ClauseTrail reports what published terms say and how they changed. It is not legal advice."}
          </p>
        </footer>
      )}
    </ToastProvider>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
