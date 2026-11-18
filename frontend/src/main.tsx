// Must stay the first import: it declares the reset cascade layer before any other stylesheet.
import "./styles/layers.css";
import React, { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { ComboBox, I18nProvider, Input, Label, ListBox, ListBoxItem, Popover } from "react-aria-components";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "@fontsource-variable/atkinson-hyperlegible-mono/wght.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/ui.css";
import "./styles/service.css";
import "./styles/answer.css";
import "./styles/home.css";
import "./styles/verify.css";
import "./styles/review.css";
import "./styles/demo.css";
import "./styles/motion.css";
import { api, type ServiceSummary } from "./lib/api";
import { DEMO_NOTICE, isDemo, routerBasename } from "./lib/demo";
import { isSlashShortcut } from "./lib/keyboard";
import { useLoad, useTitle } from "./components/ui/load";
import { ErrorLine } from "./components/ui/Marks";
import { ToastProvider } from "./components/ui/Toast";
import { ButtonLink } from "./components/ui/Button";
import { crossFadeHistory, MotionLink, MotionNavLink, PageTransition, useGo } from "./components/ui/motion";
import Home from "./pages/Home";
import Service from "./pages/Service";
import Answer from "./pages/Answer";
import Verify from "./pages/Verify";
import Review from "./pages/Review";

// The control gallery exists only in development builds; production builds drop the import.
const Gallery = import.meta.env.DEV ? lazy(() => import("./pages/Gallery")) : null;

function NotFound() {
  useTitle("Page not found");
  return (
    <div className="frame svc">
      <h1 className="svc-title">Page not found</h1>
      <p className="svc-empty-line">This address does not match a ClauseTrail page.</p>
      <ButtonLink to="/">Find an app</ButtonLink>
    </div>
  );
}

/** Top-bar app search: a combobox over the tracked apps; choosing one opens its page. */
function AppSearch() {
  const go = useGo();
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
        go(`/service/${encodeURIComponent(String(key))}`, "forward");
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

  // New page: start at the top (before the view transition captures the new page, so shared
  // elements fly to where they will rest) and move focus to the content so screen readers land
  // there, unless the new page already put the caret somewhere (Change the question).
  useLayoutEffect(() => {
    if (!firstRender.current) window.scrollTo(0, 0);
  }, [location.pathname]);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (!main.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true });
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

  // Home's own search is the page's main control, so the top bar does not repeat it there.
  const home = location.pathname === "/";
  return (
    <ToastProvider>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        {isDemo && (
          // The demo says what it is on every page, and the way back to the real data.
          <div className="demo-notice" role="note">
            <div className="frame demo-notice-inner">
              <p>{DEMO_NOTICE}</p>
              <a href="/">Go to the live tracker</a>
            </div>
          </div>
        )}
        <div className="frame topbar-inner">
          <MotionLink to="/" direction="back" className="topbar-wordmark" translate="no">
            ClauseTrail
          </MotionLink>
          {!home && <AppSearch />}
          <nav aria-label="Main" className="topbar-nav">
            <ul>
              <li>
                <MotionNavLink to="/verify" direction="lateral">
                  Verify
                </MotionNavLink>
              </li>
              <li>
                <MotionNavLink to="/review" direction="lateral">
                  Review
                </MotionNavLink>
              </li>
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" ref={main} tabIndex={-1}>
        {config.error && (
          <div className="frame">
            <ErrorLine
              className="main-error"
              message={`ClauseTrail could not load its settings (${config.error}). Check that the API is running, then reload the page.`}
            />
          </div>
        )}
        {/* One page boundary per address: it enters and leaves with the navigation's direction. */}
        <PageTransition key={location.pathname}>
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
        </PageTransition>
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

// Before the router subscribes to popstate: Back and Forward cross-fade.
crossFadeHistory();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <I18nProvider locale="en-GB">
      <BrowserRouter basename={routerBasename(isDemo)} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>
    </I18nProvider>
  </React.StrictMode>,
);
