// Must stay the first import: it fixes the cascade layer order (reset, legacy) for every stylesheet.
import "./styles/layers.css";
import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ComboBox, I18nProvider, Input, Label, ListBox, ListBoxItem, Popover } from "react-aria-components";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "@fontsource-variable/atkinson-hyperlegible-mono/wght.css";
import "./styles/legacy/legacy-tokens.css";
import "./styles/legacy/base.css";
import "./styles/legacy/components.css";
import "./styles/legacy/pages.css";
import "./styles/legacy/motion.css";
import "./styles/legacy/bridge.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/ui.css";
import "./styles/service.css";
import "./styles/answer.css";
import { api, type ServiceSummary } from "./lib/api";
import { isSlashShortcut } from "./lib/keyboard";
import { ErrorNotice, Page, useLoad } from "./components/ui";
import { ToastProvider } from "./components/ui/Toast";
import { ButtonLink } from "./components/ui/Button";
import Home from "./pages/Home";
import Service from "./pages/Service";
import Answer from "./pages/Answer";
import Verify from "./pages/Verify";
import Review from "./pages/Review";

// The control gallery exists only in development builds; production builds drop the import.
const Gallery = import.meta.env.DEV ? lazy(() => import("./pages/Gallery")) : null;

function NotFound() {
  return (
    <Page title="Page not found">
      <div className="frame svc">
        <h1 className="svc-title">Page not found</h1>
        <p className="svc-empty-line">This address does not match a ClauseTrail page.</p>
        <ButtonLink to="/">Find an app</ButtonLink>
      </div>
    </Page>
  );
}

/** Top-bar app search: a combobox over the tracked apps; choosing one opens its page. */
function AppSearch() {
  const navigate = useNavigate();
  const [apps, setApps] = useState<ServiceSummary[]>([]);
  const [text, setText] = useState("");
  useEffect(() => {
    let live = true;
    api
      .services()
      .then((list) => live && setApps(list))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return (
    <ComboBox
      className="topbar-search ui-combobox"
      defaultItems={apps}
      inputValue={text}
      onInputChange={setText}
      menuTrigger="input"
      onSelectionChange={(key) => {
        if (key == null) return;
        setText("");
        navigate(`/service/${encodeURIComponent(String(key))}`);
      }}
    >
      <Label className="sr-only">Find an app</Label>
      <Input className="ui-input ui-input--compact" placeholder="Find an app" />
      <Popover className="ui-popover ui-select-popover" offset={4} placement="bottom start">
        <ListBox
          className="ui-listbox"
          renderEmptyState={() => <p className="ui-listbox-empty">No tracked app matches.</p>}
        >
          {(app: ServiceSummary) => (
            <ListBoxItem id={app.slug} textValue={app.name} className="ui-option">
              <span className="ui-option-label">{app.name}</span>
              <span className="ui-option-meta">{app.category}</span>
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </ComboBox>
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

  // Phase 1: pages on the new system own their frame; the others keep the legacy column until phase 2.
  const rebuilt =
    /^\/service\/[^/]+(\/answer)?\/?$/.test(location.pathname) || (import.meta.env.DEV && location.pathname === "/_ui");
  return (
    <ToastProvider>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="frame topbar-inner">
          <Link to="/" className="topbar-wordmark" translate="no">
            ClauseTrail
          </Link>
          <AppSearch />
          <nav aria-label="Main" className="topbar-nav">
            <ul>
              <li>
                <NavLink to="/verify">Verify</NavLink>
              </li>
              <li>
                <NavLink to="/review">Review</NavLink>
              </li>
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" ref={main} tabIndex={-1} className={rebuilt ? "main-rebuilt" : undefined}>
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
          {Gallery && (
            <Route
              path="/_ui"
              element={
                <Suspense fallback={null}>
                  <Gallery />
                </Suspense>
              }
            />
          )}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      {/* The Answer page carries the disclaimer as its own banner, so the footer stays quiet there. */}
      {!location.pathname.endsWith("/answer") && (
        <footer className="site-foot">
          <div className="frame">
            <p>
              {config.data?.disclaimer ||
                "ClauseTrail reports what published terms say and how they changed. It is not legal advice."}
            </p>
          </div>
        </footer>
      )}
    </ToastProvider>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <I18nProvider locale="en-GB">
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>
    </I18nProvider>
  </React.StrictMode>,
);
