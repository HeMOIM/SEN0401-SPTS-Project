import React from "react";
import ReactDOM from "react-dom/client";
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { useEffect } from "react";
import { api } from "./lib/api";
import { ErrorNotice, useLoad } from "./components";
import Home from "./pages/Home";
import Service from "./pages/Service";
import Answer from "./pages/Answer";
import Verify from "./pages/Verify";
import Review from "./pages/Review";
import "./styles.css";
function App() {
  const config = useLoad(api.config, []);
  const location = useLocation();
  useEffect(() => {
    if (location.hash) {
      requestAnimationFrame(() =>
        document.getElementById(location.hash.slice(1))?.scrollIntoView(),
      );
    } else window.scrollTo(0, 0);
  }, [location.pathname, location.search, location.hash]);
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="wordmark">
            <span className="brand-mark" aria-hidden="true">
              ≋
            </span>
            ClauseTrail
          </Link>
          <nav aria-label="Main navigation">
            <NavLink to="/" end>
              Home
            </NavLink>
            <NavLink to="/verify">Verify</NavLink>
            <NavLink to="/review">Review</NavLink>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <ErrorNotice
          message={
            config.error
              ? `Configuration unavailable: ${config.error}`
              : undefined
          }
        />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/service/:slug" element={<Service />} />
          <Route path="/service/:slug/answer" element={<Answer />} />
          <Route path="/verify" element={<Verify config={config.data} />} />
          <Route path="/review" element={<Review />} />
          <Route
            path="*"
            element={
              <>
                <h1>Page not found</h1>
                <Link to="/">Return home</Link>
              </>
            }
          />
        </Routes>
      </main>
      <footer>{config.data?.disclaimer || "Loading disclaimer…"}</footer>
    </>
  );
}
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
