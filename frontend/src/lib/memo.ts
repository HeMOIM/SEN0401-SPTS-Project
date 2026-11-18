/**
 * Session memo for GET responses. A page can then draw on its first render what the page before it
 * already fetched, which is what lets a shared element (a Home strip, the asked question) find its
 * other end in the same view transition. Published versions and comparisons never change, so they
 * are reused as they are; an app's record and version list are served from memory first and
 * refreshed by the page that shows them. Failures are never remembered.
 */
import { api, type Comparison, type Service, type Version, type VersionDetail } from "./api";

const values = new Map<string, unknown>();
const pending = new Map<string, Promise<unknown>>();

/** The remembered value for `key`, if any (synchronous: safe in a first render). */
export function recall<T>(key: string): T | undefined {
  return values.get(key) as T | undefined;
}

/** Every remembered value whose key starts with `prefix`, keyed by the rest of the key. */
export function recallAll<T>(prefix: string): [string, T][] {
  return [...values.entries()]
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, value]) => [key.slice(prefix.length), value as T]);
}

/** Load and remember; a load already running for the same key is shared, not repeated. */
export function remember<T>(key: string, load: () => Promise<T>): Promise<T> {
  const running = pending.get(key) as Promise<T> | undefined;
  if (running) return running;
  const promise = load().then(
    (value) => {
      values.set(key, value);
      pending.delete(key);
      return value;
    },
    (error: unknown) => {
      pending.delete(key);
      throw error;
    },
  );
  pending.set(key, promise);
  return promise;
}

/** The remembered value at once when there is one, else load and remember it. */
export function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  return values.has(key) ? Promise.resolve(values.get(key) as T) : remember(key, load);
}

/** Drop everything (tests). */
export function forgetAll() {
  values.clear();
  pending.clear();
}

export const memoKey = {
  service: (slug: string) => `service:${slug}`,
  versions: (slug: string) => `versions:${slug}`,
  version: (slug: string, no: number) => `version:${slug}:${no}`,
  compare: (slug: string, from: number, to: number) => `compare:${slug}:${from}-${to}`,
};

/** The GET calls the trail pages share, through the memo (same endpoints as lib/api). */
export const memoApi = {
  /** Always asks the API (a running request is shared); the answer refreshes the memo. */
  service: (slug: string) => remember<Service>(memoKey.service(slug), () => api.service(slug)),
  versions: (slug: string) => remember<Version[]>(memoKey.versions(slug), () => api.versions(slug)),
  /** Published versions and comparisons never change: asked once per session. */
  version: (slug: string, no: number) =>
    cached<VersionDetail>(memoKey.version(slug, no), () => api.version(slug, no)),
  compare: (slug: string, from: number, to: number) =>
    cached<Comparison>(memoKey.compare(slug, from, to), () => api.compare(slug, from, to)),
};

/** Fetch an app's record ahead of a likely click (pointer over or focus on its link). */
export function prefetchService(slug: string) {
  if (values.has(memoKey.service(slug)) || pending.has(memoKey.service(slug))) return;
  memoApi.service(slug).catch(() => undefined);
}
