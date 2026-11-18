/**
 * The demo with fictional apps lives in the same build under /demo: there the router's basename is
 * /demo and the API is the demo API under /demo-api (the web server proxies /demo-api to the demo
 * API's /api). Pure functions, so the mode and the demo panel's words are testable.
 */
import { formatDate } from "./helpers";

export const DEMO_BASE = "/demo";
export const DEMO_API_ROOT = "/demo-api";
/** Public on purpose: the demo's Review sign-in shows it. */
export const DEMO_TOKEN = "ct_demo_operator_token";
export const DEMO_NOTICE = "Demo with fictional apps. Not real companies’ terms.";

export const isDemoPath = (pathname: string) => pathname === DEMO_BASE || pathname.startsWith(`${DEMO_BASE}/`);

/** True when this page load is the demo (decided once, from the address the app was opened at). */
export const isDemo = typeof window !== "undefined" && isDemoPath(window.location.pathname);

/** The router basename: /demo in the demo, none on the live tracker. */
export const routerBasename = (demo: boolean) => (demo ? DEMO_BASE : undefined);

/** Where API paths go: `<live base>/api` on the live tracker, `/demo-api` (or VITE_DEMO_API_URL) in the demo. */
export function apiPrefix(demo: boolean, liveBase: string, demoRoot: string = DEMO_API_ROOT): string {
  return demo ? demoRoot.replace(/\/$/, "") : `${liveBase.replace(/\/$/, "")}/api`;
}

/** The demo keeps its own operator token, so signing in to the demo never touches the live one. */
export const tokenKey = (demo: boolean) => (demo ? "clausetrail-demo-token" : "clausetrail-token");

/**
 * A fictional app's policy address (https://quickbite.example/privacy) read on the demo website, which
 * the demo API serves under /demo-site/<host>/<path>; any other address is left as it is.
 */
export function demoSitePath(sourceUrl: string): string | null {
  try {
    const url = new URL(sourceUrl);
    if (!url.hostname.endsWith(".example")) return null;
    return `/demo-site/${url.hostname}${url.pathname}`;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ the demo panel's words */

export interface DemoStep {
  step: number;
  label: string;
  description: string;
}

/** One page of the demo website, as GET /api/operator/demo/site lists it. */
export interface DemoPage extends DemoStep {
  slug: string;
  appName: string;
  doc: string;
  docName: string;
  url: string;
  sitePath: string;
  blockedByRobots: boolean;
  steps: number;
  next: DemoStep | null;
}

export interface DemoReset {
  running: boolean;
  startedAt: string | null;
  endedAt: string | null;
  error: string;
  versions: number;
}

export interface DemoSite {
  pages: DemoPage[];
  snapshotSample: { slug: string; appName: string; sourceUrl: string; download: string; fileName: string };
  reset: DemoReset;
  contractAddress: string | null;
}

/** "QuickBite privacy policy". */
export const pageTitle = (page: Pick<DemoPage, "appName" | "docName">) => `${page.appName} ${page.docName.toLowerCase()}`;

/** "Version 2 of 3: July 2026 notice", plus the robots.txt block when there is one. */
export function stepLine(page: Pick<DemoPage, "step" | "steps" | "label" | "blockedByRobots">): string {
  const line = `Version ${page.step} of ${page.steps} on the website: ${page.label}`;
  return page.blockedByRobots ? `${line}. Its robots.txt asks crawlers not to fetch it.` : line;
}

/** What publishing the next version would change, or why there is nothing to publish. */
export function nextLine(page: Pick<DemoPage, "next">): string {
  return page.next ? `Next: ${page.next.description}` : "No further version is prepared for this page.";
}

/** The toast after the website published a page's next version. */
export function publishedLine(page: Pick<DemoPage, "appName" | "docName" | "label" | "step">): string {
  return `The demo website now shows version ${page.step} of the ${pageTitle(page)}: ${page.label}. Press Re-crawl on ${page.appName} under Tracked apps.`;
}

/** The reset's state in words ("" before the first reset of this API process). */
export function resetLine(reset: DemoReset): string {
  if (reset.running) return "Resetting the demo. Rebuilding every app takes about a minute.";
  if (reset.error) return `The reset stopped: ${reset.error}`;
  if (reset.endedAt)
    return `The demo was reset at ${formatDate(reset.endedAt, true)} (${reset.versions} ${reset.versions === 1 ? "version" : "versions"} rebuilt).`;
  return "";
}
