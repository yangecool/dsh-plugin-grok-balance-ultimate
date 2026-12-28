/**
 * Live model catalog of the configured Grok route.
 *
 * The account's `/models` listing is the authoritative catalog (grok-build
 * reads the same endpoint), so a model the service starts serving — or stops
 * serving — reaches the picker without a plugin release. The listing is cached
 * per route for a short TTL and de-duplicated across concurrent callers; any
 * failure keeps the last good listing (or yields none) so selection degrades to
 * the built-in table instead of failing.
 */

import { createHash } from 'node:crypto';
import { GROK_EFFORT_LEVELS, GROK_MODALITIES, GROK_REASONING_SUMMARIES, SUBSCRIPTION_BASE_URL } from './constants.js';
import { attributionHeaders } from '@deepseek-ai/dsh-llm';
import {
  CLIENT_VERSION,
  TOKEN_AUTH_VALUE,
  UPSTREAM_TIMEOUT_MS,
} from '../constants.js';

/** How long one route's listing stays fresh before a refetch. */
const DEFAULT_TTL_MS = 5 * 60_000;

/** A listing reply larger than this is refused; a truncated listing is not parseable. */
const MAX_RESPONSE_BYTES = 1024 * 1024;

/** A positive integer field of a listing entry, or undefined when absent or unusable. */
function positive(...candidates) {
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isSafeInteger(candidate) && candidate > 0) return candidate;
  }
  return undefined;
}

/** A non-empty string field of a listing entry, or undefined. */
function text(...candidates) {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) return candidate.trim();
  }
  return undefined;
}

function level(value) {
  const effort = typeof value === 'string' ? value.toLowerCase() : undefined;
  return GROK_EFFORT_LEVELS.includes(effort) ? effort : undefined;
}

/** Grok Build menus use strings or { value, default }. Public API menus
 * with no valid default deliberately leave the choice to the server. */
function reasoningOf(raw, meta) {
  const explicit = raw.reasoningEfforts ?? raw.reasoning_efforts ?? meta.reasoningEfforts;
  const supported = raw.supportsReasoningEffort ?? raw.supports_reasoning_effort ?? meta.supportsReasoningEffort;
  const caps = raw.capabilities;
  const legacy = level(raw.reasoningEffort ?? raw.reasoning_effort ?? meta.reasoningEffort);
  for (const menu of [explicit, caps?.reasoning_effort]) {
    if (!Array.isArray(menu)) continue;
    const efforts = new Set();
    let marked;
    for (const option of menu) {
      const value = level(option?.value ?? option);
      if (!value) continue;
      efforts.add(value);
      if (option?.default === true) marked ??= value;
    }
    const publicMenu = menu !== explicit;
    if (!efforts.size && !publicMenu) continue;
    const preferred = publicMenu ? level(caps.default_reasoning_effort) : marked ?? legacy;
    return {
      reasoningEfforts: [...efforts],
      ...(efforts.has(preferred) ? { defaultEffort: preferred } : publicMenu ? { serverDefault: true } : {}),
    };
  }
  if (explicit === false || supported === false) return { reasoningEfforts: [] };
  return legacy ? { defaultEffort: legacy } : {};
}

/** Only model identifiers can be routed. Never adopt a listing's URLs or headers. */
function variantsOf(raw) {
  const variants = new Map();
  if (Array.isArray(raw.variants)) {
    for (const variant of raw.variants) {
      const effort = level(variant?.effort);
      const id = text(variant?.model_id, variant?.modelId);
      if (effort && id && /^[!-~]+$/.test(id)) variants.set(effort, id);
    }
  }
  return variants.size ? { variants } : {};
}

/**
 * Read one listing reply into normalized model entries. Entries without a
 * usable id are skipped rather than failing the whole listing.
 * @param {unknown} body - parsed listing reply.
 * @returns normalized entries in endpoint order.
 */
export function readListing(body) {
  const data = body?.data;
  if (!Array.isArray(data)) return [];
  const models = [];
  const seen = new Set();
  for (const raw of data) {
    if (raw === null || typeof raw !== 'object') continue;
    const meta = raw._meta ?? {};
    const target = text(raw.model, raw.modelId, meta.model, meta.modelId);
    const id = text(raw.id, target);
    if (raw.hidden === true || meta.hidden === true) continue;
    if (!id || seen.has(id) || !/^[!-~]+$/.test(id)) continue;
    const backend = raw.apiBackend ?? raw.api_backend;
    if (backend && backend !== 'responses') continue;
    const modalities = raw.inputModalities ?? raw.input_modalities ?? raw.capabilities?.input_modalities;
    const outputs = raw.outputModalities ?? raw.output_modalities ?? raw.capabilities?.output_modalities;
    const input = Array.isArray(modalities) && modalities.length
      ? GROK_MODALITIES.filter((mode) => modalities.includes(mode)) : undefined;
    if (input && !input.includes('text')) continue;
    if (Array.isArray(outputs) && outputs.length && !outputs.includes('text')) continue;
    seen.add(id);
    const name = text(raw.name, raw.display_name, raw.displayName);
    const description = text(raw.description);
    const windows = raw.contextWindows ?? raw.context_windows ?? meta.contextWindows;
    const contextWindow = positive(raw.contextWindow, raw.context_window, raw.context_length,
      meta.contextWindow, meta.totalContextTokens)
      ?? (Array.isArray(windows) ? windows.find((n) => positive(n) !== undefined) : undefined);
    const maxTokens = positive(raw.maxOutputTokens, raw.max_output_tokens, raw.maxCompletionTokens,
      raw.max_completion_tokens, raw.maxTokens, raw.max_tokens, meta.maxOutputTokens);
    const maxRequestBytes = positive(raw.maxRequestBytes, raw.max_request_bytes);
    const remaining = raw.compactionsRemaining ?? raw.compactions_remaining
      ?? meta.compactionsRemaining ?? raw.sendCompactionsRemaining ?? raw.send_compactions_remaining ?? meta.sendCompactionsRemaining;
    const summary = raw.reasoningSummary ?? raw.reasoning_summary;
    const streamTools = raw.streamToolCalls ?? raw.stream_tool_calls;
    const topP = raw.topP ?? raw.top_p;
    const threshold = raw.compactionAtTokens ?? raw.compaction_at_tokens ?? meta.compactionAtTokens;
    const percent = raw.autoCompactThresholdPercent ?? raw.auto_compact_threshold_percent;
    const search = raw.supportsBackendSearch ?? raw.supports_backend_search ?? meta.supportsBackendSearch;
    models.push({
      id,
      ...reasoningOf(raw, meta),
      ...variantsOf(raw),
      ...(GROK_REASONING_SUMMARIES.includes(summary) ? { reasoningSummary: summary } : {}),
      ...(typeof streamTools === 'boolean' ? { streamToolCalls: streamTools } : {}),
      ...(Number.isFinite(raw.temperature) && raw.temperature >= 0 && raw.temperature <= 2
        ? { temperature: raw.temperature } : {}),
      ...(Number.isFinite(topP) && topP > 0 && topP <= 1 ? { topP } : {}),
      ...(maxRequestBytes ? { maxRequestBytes } : {}),
      ...(remaining === true || (Number.isInteger(remaining) && remaining >= 0 && remaining <= 255)
        ? { compactionsRemaining: remaining } : {}),
      ...(positive(threshold) ? { compactionAtTokens: threshold } : {}),
      ...(threshold === true ? {
        compactionPercent: Number.isInteger(percent) && percent > 0 && percent <= 100 ? percent : 85,
      } : {}),
      ...(target && id !== target && /^[!-~]+$/.test(target) ? { target } : {}),
      ...(typeof search === 'boolean' ? { supportsBackendSearch: search } : {}),
      ...(input === undefined ? {} : { input }),
      ...(name === undefined ? {} : { name }),
      ...(description === undefined ? {} : { description }),
      ...(contextWindow === undefined ? {} : { contextWindow }),
      ...(maxTokens === undefined ? {} : { maxTokens }),
    });
  }
  return models;
}

/**
 * Build the live catalog bound to one module instance.
 * @param {object} options - wiring options.
 * @param {typeof globalThis.fetch} options.fetch - transport shared with inference.
 * @param {(profile: object) => Promise<string | undefined>} options.resolveBearer - current bearer/API key for one resolved profile.
 * @param {() => object | null} [options.readLogin] - local subscription identity for the official proxy.
 * @param {() => void} [options.onChange] - notify DSH of response-driven updates.
 * @param {{warn?: Function, debug?: Function}} [options.logger] - diagnostics sink.
 * @param {() => number} [options.now] - clock used for the TTL.
 * @param {number} [options.ttlMs] - freshness window; defaults to five minutes.
 * @returns The shared list, page snapshot and lifecycle methods.
 */
export function createRemoteCatalog({ fetch, resolveBearer, readLogin, onChange, logger, now = () => Date.now(), ttlMs = DEFAULT_TTL_MS }) {
  // Only one credential's listing is retained per route. A late response
  // can update its own entry, never repopulate a signed-out account.
  const routes = new Map();
  let closed = false;

  async function load(route, profile, signal, bearer, entry) {
    const previous = entry.entries;
    entry.stale = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(3_000, UPSTREAM_TIMEOUT_MS));
    const combined = signal === undefined ? controller.signal : AbortSignal.any([signal, controller.signal]);
    try {
      const login = profile.authMode === 'grok-subscription' ? readLogin?.() : undefined;
      const userId = login?.accessToken === bearer ? login.userId : undefined;
      const response = await fetch(`${profile.baseURL.replace(/\/+$/, '')}/models`, {
        method: 'GET',
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${bearer}`,
          ...(profile.authMode === 'grok-subscription'
            ? {
              'x-xai-token-auth': TOKEN_AUTH_VALUE,
              ...(userId ? { 'x-userid': userId } : {}),
              'x-grok-client-version': CLIENT_VERSION,
              'x-grok-client-mode': 'interactive',
            }
            : {}),
          ...attributionHeaders(),
        },
        redirect: 'error',
        signal: combined,
      });
      if (!response.ok) {
        logger?.debug?.(`grok catalog: "${route}" listing answered ${response.status}`);
        return previous;
      }
      const body = await response.text();
      if (body.length > MAX_RESPONSE_BYTES) {
        logger?.warn?.(`grok catalog: "${route}" listing exceeds ${MAX_RESPONSE_BYTES} bytes; keeping the previous list`);
        return previous;
      }
      const entries = readListing(JSON.parse(body));
      if (entries.length === 0) return previous;
      if (closed) return previous;
      entry.etag = response.headers?.get('etag');
      entry.generation = {};
      entry.entries = entries;
      entry.stale = false;
      entry.updatedAt = now();
      entry.refreshAt = entry.updatedAt + ttlMs;
      return entries;
    } catch (error) {
      logger?.debug?.(`grok catalog: "${route}" listing failed (${String(error?.message ?? error)})`);
      return previous;
    } finally {
      clearTimeout(timer);
    }
  }

  /** A manual refresh bypasses the TTL but joins any load already in progress. */
  async function snapshot(route, profile, { signal, credential, force = false } = {}) {
    const empty = { entries: [], status: 'unavailable' };
    if (profile.authMode === 'grok-subscription' && profile.baseURL.replace(/\/+$/, '') !== SUBSCRIPTION_BASE_URL) return empty;
    const key = JSON.stringify([route, profile.baseURL, profile.authMode]);
    if (closed) return { ...empty, entries: routes.get(key)?.entries ?? [] };
    let bearer = credential;
    try {
      bearer ??= await resolveBearer(profile);
    } catch {
      return empty;
    }
    if (closed || signal?.aborted) return empty;
    if (!bearer) {
      routes.delete(key);
      return { ...empty, status: 'login' };
    }
    const principal = createHash('sha256').update(bearer).digest('hex');
    let entry = routes.get(key);
    if (entry?.principal !== principal) {
      entry = { principal, entries: [], refreshAt: 0 };
      routes.set(key, entry);
    }
    if (!entry.pending && (force || now() >= entry.refreshAt)) {
      // Avoid repeatedly delaying a tool loop when the catalog is unavailable.
      entry.refreshAt = now() + Math.min(30_000, ttlMs);
      entry.pending = load(route, profile, signal, bearer, entry)
        .finally(() => {
          if (signal?.aborted) entry.refreshAt = 0;
          entry.pending = undefined;
        });
    }
    await entry.pending;
    if (routes.get(key) !== entry || closed || !entry.entries.length) return empty;
    if (profile.authMode === 'grok-subscription' && readLogin && readLogin()?.accessToken !== bearer) return empty;
    return { entries: entry.entries, updatedAt: entry.updatedAt, status: entry.stale ? 'stale' : 'live' };
  }

  // Bind response observations to the exact catalog generation and account
  // at dispatch. An old request must never mutate a newly refreshed listing.
  function observe(route, profile, model, bearer, wireId) {
    if (closed || profile.modelsDeclared || profile.authMode !== 'grok-subscription'
      || profile.baseURL !== SUBSCRIPTION_BASE_URL) return;
    const key = JSON.stringify([route, profile.baseURL, profile.authMode]);
    const entry = routes.get(key);
    if (!entry || entry.principal !== createHash('sha256').update(bearer).digest('hex')) return;
    const generation = entry.generation;
    return headers => {
      const valid = () => !closed && routes.get(key) === entry && (!readLogin || readLogin()?.accessToken === bearer);
      if (!valid() || entry.generation !== generation || entry.pending) return;
      const etag = headers.get('x-models-etag');
      const refresh = etag && etag.length <= 256 && etag !== entry.etag && etag !== entry.requestedEtag
        && (!entry.stale || now() >= entry.refreshAt);
      // Never apply one variant's limits to every other effort.
      const direct = wireId === (model.target ?? model.id);
      const readLimit = name => {
        const value = headers.get(name);
        return /^[1-9]\d{0,14}$/.test(value) ? Number(value) : undefined;
      };
      const contextWindow = readLimit('x-grok-context-window');
      const maxTokens = readLimit('x-grok-max-completion-tokens');
      function applyLimits() {
        if (!direct) return false;
        const index = entry.entries.findIndex(item => item.id === model.id);
        const current = entry.entries[index];
        if (!current || wireId !== (current.target ?? current.id)) return false;
        const changes = {};
        if (contextWindow > Math.max(current.contextWindow ?? 0, model.contextWindow)) changes.contextWindow = contextWindow;
        if (maxTokens && maxTokens <= 0xffffffff && maxTokens !== (current.maxTokens ?? model.maxTokens)) {
          changes.maxTokens = maxTokens;
        }
        if (!Object.keys(changes).length) return false;
        entry.entries = entry.entries.with(index, { ...current, ...changes });
        return true;
      }
      if (!refresh) {
        if (etag && etag === entry.etag) entry.requestedEtag = undefined;
        if (applyLimits()) onChange?.();
        return;
      }
      // Subsequent inference joins the shared refresh. Apply limits from the
      // same response after the listing, even if the refresh went offline.
      entry.requestedEtag = etag;
      void snapshot(route, profile, { force: true, credential: bearer }).then(result => {
        if (!valid()) return;
        if (result.status !== 'live') entry.requestedEtag = undefined;
        if (applyLimits() || result.status === 'live') onChange?.();
      }).catch(() => { entry.requestedEtag = undefined; });
    };
  }

  return {
    observe, snapshot,
    async list(route, profile, signal, credential) {
      return (await snapshot(route, profile, { signal, credential })).entries;
    },

    /** Stop accepting loads; in-flight results are dropped. */
    close() {
      closed = true;
    },
  };
}
