import { apiPrefix, DEMO_API_ROOT, demoSitePath, isDemo, type DemoPage, type DemoSite } from "./demo";

export type Status =
  | "captured"
  | "extracted"
  | "invalid"
  | "rejected"
  | "validated"
  | "in_review"
  | "approved"
  | "published"
  | "anchoring"
  | "anchored"
  | "anchor_pending";
export interface ConceptChip {
  id: string;
  label: string;
  kind?: string;
  category?: string;
}
export interface Concept extends ConceptChip {
  iri: string;
  altLabels: string[];
  definition: string;
  kind: string;
  kindLabel: string;
  scheme: string;
  broader: string | null;
  top: string;
  deprecated: boolean;
  kvkk: string | null;
  gdpr: string | null;
}
export interface Config {
  chainId: number;
  contractAddress: string;
  publicRpcUrl: string;
  etherscanBaseUrl: string;
  publicBaseIri: string;
  disclaimer: string;
  confidenceThreshold: number;
}
export interface Version {
  versionNo: number;
  capturedAt: string;
  sourceUrl: string;
  docHash: string;
  status: Status;
  anchorTx?: string | null;
  anchorUrl?: string | null;
  blockTime?: string | null;
  clauseRoot?: string | null;
}
export interface Timeline extends Version {
  id: number;
  iri: string;
  previousVersionNo?: number | null;
  changeCount?: number;
  changedCategories?: ConceptChip[];
}
export interface ServiceSummary {
  slug: string;
  name: string;
  category: string;
  versionCount: number;
  latestVersion: Version | null;
}
export interface Service {
  slug: string;
  name: string;
  category: string;
  serviceId: number;
  active: boolean;
  policyUrls: string[];
  iri: string;
  timeline: Timeline[];
}
export interface Recent {
  slug: string;
  name: string;
  category: string;
  version: Timeline;
}
export interface Clause {
  id: string;
  iri: string;
  versionNo: number;
  position: number;
  text: string;
}
export interface VersionClause {
  id: string;
  position: number;
  text: string;
  clauseHash: string;
  confidence: number;
  reviewed: boolean;
  concepts: { id: string; label: string }[];
  iri: string;
}
export interface VersionDetail extends Version {
  id: number;
  iri: string;
  clauses: VersionClause[];
}
export interface Change {
  changeType: "added" | "removed" | "modified";
  oldClause: Clause | null;
  newClause: Clause | null;
  concepts: ConceptChip[];
  citation: string;
}
export interface CategoryChange {
  concept: string;
  conceptLabel: string;
  kind: string;
  kindLabel: string;
  category: string;
  categoryLabel: string;
  changeType: Change["changeType"];
  oldClause: Clause | null;
  newClause: Clause | null;
}
export interface Comparison {
  service: string;
  from: Timeline;
  to: Timeline;
  changeRecords: number;
  categories: {
    id: string;
    label: string;
    kind: string;
    kindLabel: string;
    changes: CategoryChange[];
  }[];
  changes: Change[];
}
export interface Answer {
  questionId: number;
  service: string;
  serviceName: string;
  question: string;
  answer: string;
  supported: boolean;
  sentences: { text: string; citations: string[] }[];
  changes: Change[];
  versions: Version[];
  matchedConcepts: { id: string; label: string }[];
  generatedBy: string;
  latencyMs: number;
  disclaimer: string;
}
export interface Verification {
  serviceId: number;
  versionNo: number;
  docHash: string;
  clauseRoot: string;
  anchorTx: string | null;
  blockTime: string | null;
  contractAddress: string;
  chainId: number;
}
export interface ReviewClause {
  id: number;
  clauseId: string;
  service: string;
  serviceName: string;
  versionId: number;
  versionNo: number;
  position: number;
  text: string;
  confidence: number;
  reviewStatus: string;
  concepts: ConceptChip[];
}
export interface ReviewVersion {
  id: number;
  service: string;
  serviceName: string;
  versionNo: number;
  sourceUrl: string;
  capturedAt: string;
  status: Status;
  pendingClauses: number;
  clauseCount: number;
  rejectionReason: string | null;
  anchorError: string | null;
  lastRun: {
    attempt: number;
    outcome: string;
    model: string;
    report: string;
  } | null;
}
export interface Queue {
  lowConfidence: ReviewClause[];
  inReview: ReviewVersion[];
  rejected: ReviewVersion[];
  anchorPending: ReviewVersion[];
}
export type CrawlTrigger = "manual" | "scheduled" | "snapshot";
export type CrawlOutcome = "queued" | "running" | "ok" | "partial" | "failed";
/** A version a crawl run captured, with where it stands now. */
export interface CrawlNewVersion {
  versionId: number;
  versionNo: number;
  sourceUrl: string;
  docHash: string;
  status: Status;
  /** Why a captured or invalid version has not left the AI step yet ("" when there is no reason). */
  waitingReason: string;
}
/** One crawl run: a re-crawl, the daily check or a snapshot upload, with what each URL gave. */
export interface CrawlRun {
  id: number;
  service: string | null;
  serviceName: string | null;
  trigger: CrawlTrigger;
  outcome: CrawlOutcome;
  startedAt: string;
  endedAt: string | null;
  lines: string[];
  newVersions: CrawlNewVersion[];
}
export interface TrackedService {
  slug: string;
  name: string;
  category: string;
  policyUrls: string[];
  active: boolean;
  serviceId: number;
  /** The newest crawl run of this app (null before its first check). */
  lastCrawl?: CrawlRun | null;
}
export interface OperatorServices {
  tracked: TrackedService[];
  agreed: {
    slug: string;
    name: string;
    category: string;
    policyUrls: string[];
    allowedDomains: string[];
    tracked: boolean;
  }[];
}
export const baseUrl = (
  // empty string = same origin (API proxied by the web server)
  import.meta.env.VITE_API_URL ?? "http://localhost:8000"
).replace(/\/$/, "");
const enc = encodeURIComponent;
/** Live tracker: `<base>/api/...`; the demo under /demo: its own API under /demo-api (see lib/demo.ts). */
const prefix = apiPrefix(isDemo, baseUrl, import.meta.env.VITE_DEMO_API_URL ?? DEMO_API_ROOT);
export const apiUrl = (path: string) => `${prefix}${path}`;
/** Where a policy's own address opens: in the demo, a fictional app's page on the demo website. */
export const sourceHref = (sourceUrl: string) => {
  const site = isDemo ? demoSitePath(sourceUrl) : null;
  return site ? apiUrl(site) : sourceUrl;
};
async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (typeof options.body === "string")
    headers.set("Content-Type", "application/json");
  const response = await fetch(apiUrl(path), { ...options, headers });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body: { detail?: unknown } = await response.json();
      if (body.detail)
        message =
          typeof body.detail === "string"
            ? body.detail
            : JSON.stringify(body.detail);
    } catch {
      /* non-JSON error */
    }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}
const post = (body?: unknown): RequestInit => ({
  method: "POST",
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
export const api = {
  config: () => request<Config>("/config"),
  concepts: (token?: string) => request<Concept[]>("/concepts", {}, token),
  services: (q = "") => request<ServiceSummary[]>(`/services?q=${enc(q)}`),
  recent: () => request<Recent[]>("/services/recent"),
  service: (slug: string) => request<Service>(`/services/${enc(slug)}`),
  /** Every captured version of the app, in all states (the trail's dashed rows). */
  versions: (slug: string) => request<Version[]>(`/services/${enc(slug)}/versions`),
  /** One published version with its ordered clauses. */
  version: (slug: string, no: number) =>
    request<VersionDetail>(`/services/${enc(slug)}/versions/${no}`),
  compare: (slug: string, from: number, to: number) =>
    request<Comparison>(`/services/${enc(slug)}/compare?from=${from}&to=${to}`),
  ask: (service: string, question: string, since?: string) =>
    request<Answer>(
      "/ask",
      post({ service, question, ...(since ? { since } : {}) }),
    ),
  verify: (slug: string, no: number) =>
    request<Verification>(`/verify/${enc(slug)}/${no}`),
  text: async (slug: string, no: number) => {
    const response = await fetch(
      apiUrl(`/services/${enc(slug)}/versions/${no}/text`),
    );
    if (!response.ok)
      throw new Error(`Unable to fetch tracked text (${response.status})`);
    return response.text();
  },
  normalise: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<{ text: string; docHash: string; words: number }>(
      "/normalise",
      { method: "POST", body },
    );
  },
  me: (token: string) =>
    request<{ id: number; name: string; role: string }>(
      "/operator/me",
      {},
      token,
    ),
  queue: (token: string) => request<Queue>("/operator/queue", {}, token),
  operatorServices: (token: string) =>
    request<OperatorServices>("/operator/services", {}, token),
  clauseAction: (
    token: string,
    id: number,
    action: "approve" | "reject" | "correct",
    concepts?: string[],
  ) =>
    request<ReviewClause>(
      `/operator/clauses/${id}/${action}`,
      post(concepts ? { concepts } : undefined),
      token,
    ),
  versionAction: (
    token: string,
    id: number,
    action: "publish" | "reject" | "retry-anchor",
    reason?: string,
  ) =>
    request<ReviewVersion>(
      `/operator/versions/${id}/${action}`,
      post(action === "reject" ? { reason } : undefined),
      token,
    ),
  addService: (token: string, service: string, policyUrls?: string[]) =>
    request<
      Pick<
        TrackedService,
        "slug" | "name" | "policyUrls" | "active" | "serviceId"
      >
    >(
      "/operator/services",
      post({ service, ...(policyUrls?.length ? { policyUrls } : {}) }),
      token,
    ),
  removeService: (token: string, slug: string) =>
    request<{ slug: string; active: boolean }>(
      `/operator/services/${enc(slug)}`,
      { method: "DELETE" },
      token,
    ),
  crawl: (token: string, slug: string) =>
    request<{ queued: boolean; service: string; run: CrawlRun }>(
      `/operator/services/${enc(slug)}/crawl`,
      post(),
      token,
    ),
  crawlRun: (token: string, id: number) => request<CrawlRun>(`/operator/crawl-runs/${id}`, {}, token),
  crawlRuns: (token: string, service: string, limit = 5) =>
    request<CrawlRun[]>(`/operator/crawl-runs?service=${enc(service)}&limit=${limit}`, {}, token),
  snapshot: (token: string, slug: string, source: string, file: File) => {
    const body = new FormData();
    body.append("source_url", source);
    body.append("file", file);
    return request<{ created: boolean; versionNo: number | null }>(
      `/operator/services/${enc(slug)}/snapshot`,
      { method: "POST", body },
      token,
    );
  },
  /** Demo API only: the demo website's pages, the snapshot sample and the reset status. */
  demoSite: (token: string) => request<DemoSite>("/operator/demo/site", {}, token),
  /** Demo API only: the demo website publishes the next prepared version of one page. */
  demoNext: (token: string, slug: string, doc: string) =>
    request<DemoPage>(`/operator/demo/site/${enc(slug)}/${enc(doc)}/next`, post(), token),
  /** Demo API only: rebuild the seed world in the background (poll demoSite for the result). */
  demoReset: (token: string) => request<{ reset: DemoSite["reset"] }>("/operator/demo/reset", post(), token),
};
