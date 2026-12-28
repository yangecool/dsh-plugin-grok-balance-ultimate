/**
 * Direct Grok Build-compatible Responses adapter with no model SDK.
 *
 * Transport is injected by the plugin. Recovery is scoped to Grok requests
 * and uses the host's ordinary retry and image offload boundaries.
 */

import { randomBytes, randomUUID } from 'node:crypto';
import {
  attributionHeaders,
  CONTEXT_WINDOW_EXCEEDED_CODE,
  isContextWindowExceededError,
  isQuotaExceededError,
  LlmAdapter,
  LlmError,
  ProviderRequestId,
  QUOTA_EXCEEDED_CODE,
  ReasoningEffortId,
} from '@deepseek-ai/dsh-llm';
import { deadline, idleWatchdog, timeoutOf } from '@deepseek-ai/dsh-timeout';
import {
  BACKEND_SEARCH_MODELS,
  GROK_AUTHENTICATE_RESPONSE,
  GROK_BUILD_CLIENT_VERSION,
  GROK_CLIENT_IDENTIFIER,
  GROK_TOKEN_AUTH,
  GROK_REASONING_EFFORTS,
  SUBSCRIPTION_PROXY_HOST,
} from './constants.js';
import { conversationGroup } from './context.js';
import { compactionHeaders, fitImageBudget, offloadError } from './recovery.js';
import { serializeGrokRequest } from './serialize.js';
import { parseGrokSse } from './sse.js';
import { autoReviewDecisionStream, translateGrokResponses } from './stream.js';

const STREAM_IDLE_TIMEOUT_CODE = 'LLM_STREAM_IDLE_TIMEOUT';
const REQUEST_TIMEOUT_CODE = 'GROK_REQUEST_TIMEOUT';

/**
 * Lifecycle dependencies supplied by the owning module wiring.
 * @typedef {object} GrokAdapterOptions
 * @property {object} [recovery] - bounded retry state for this module.
 * @property {object} [readings] - local context readings, keyed by account, session and model.
 * @property {Function} [readLogin] - current native subscription identity.
 * @property {Function} [resolveRoot] - root of the active DSH subagent chain.
 * @property {object} [usage] - subscription accounting, bound before the response starts.
 * @property {() => ReadonlyMap<string, object>} profiles - current immutable profiles; one map is captured before each operation's first await.
 * @property {(provider: string, profile: object) => Promise<string>} resolveApiKey - resolve the bearer/API key for the exact captured profile.
 * @property {() => import('@deepseek-ai/dsh-attachment').AttachmentStore | undefined} [resolveAttachments] - resolve durable image bytes when a request carries image content.
 * @property {() => readonly import('./serialize.js').GrokHostedToolSpec[]} [resolveHostedTools] - hosted Responses tools this deployment owns.
 * @property {() => string} resolveAgentId - stable native `$GROK_HOME/agent_id`, used only for subscription traffic.
 * @property {{list(route: string, profile: object, signal?: AbortSignal, credential?: string): Promise<readonly object[]>, snapshot: Function}} [catalog] - live model listing of the configured route; absent keeps the built-in catalog.
 * @property {typeof globalThis.fetch} [requestFetch] - transport selected at module startup.
 */

/** Advertise one resolved model with the Harness's catalog fields. */
function modelInfo(provider, model) {
  return {
    provider,
    id: model.id,
    name: model.name,
    ...(model.description === undefined ? {} : { description: model.description }),
    inputModalities: [...model.input],
  };
}

/** Route-capability fallback for a model id the catalog does not list. */
function fallbackModel(profile, model) {
  return {
    id: model,
    name: model,
    contextWindow: profile.defaultContextWindow,
    input: profile.defaultInput,
    reasoningEfforts: GROK_REASONING_EFFORTS,
    reasoningSummary: 'concise',
  };
}

/** Case-insensitive lookup of one configured header. */
function configuredHeader(headers, wanted) {
  return Object.entries(headers).find(([name]) => name.toLowerCase() === wanted.toLowerCase())?.[1];
}

/**
 * grok-build device identity headers for subscription traffic.
 * @param {Readonly<Record<string, string>>} headers - configured profile headers.
 * @returns the static identity header set.
 */
function grokBuildIdentityHeaders(headers) {
  const override = process.env.GROK_CLIENT_VERSION?.trim();
  const version = override === undefined || override.length === 0 ? GROK_BUILD_CLIENT_VERSION : override;
  const os = process.platform === 'darwin' ? 'macos' : process.platform;
  const arch = process.arch === 'arm64' ? 'aarch64' : process.arch === 'x64' ? 'x86_64' : process.arch;
  const mode = configuredHeader(headers, 'x-grok-client-mode')?.trim().toLowerCase() === 'headless'
    ? 'headless'
    : 'interactive';
  return {
    'x-xai-token-auth': GROK_TOKEN_AUTH,
    'x-authenticateresponse': GROK_AUTHENTICATE_RESPONSE,
    'x-grok-client-identifier': GROK_CLIENT_IDENTIFIER,
    'x-grok-client-version': version,
    'x-grok-client-mode': mode,
    'user-agent': `grok-shell/${version} (${os}; ${arch})`,
  };
}

/** One W3C trace-parent value for a single call. */
function traceparent() {
  return `00-${randomBytes(16).toString('hex')}-${randomBytes(8).toString('hex')}-01`;
}

/**
 * Per-call routing headers for subscription traffic. Auxiliary purposes get
 * their own conversation/req id namespaces so they never collide with the
 * parent conversation's routing slot.
 * @param {import('@deepseek-ai/dsh-llm').GenerateOptions} options - the assembled request.
 * @param {string} agentId - stable native agent id.
 * @returns the per-call header set.
 */
function grokBuildCallHeaders(options, agentId) {
  const sessionId = options.sessionId === undefined ? '' : String(options.sessionId);
  if (options.purpose === 'compaction') {
    return {
      traceparent: traceparent(),
      'x-grok-conv-id': sessionId,
      'x-grok-req-id': `xai-compact-${randomUUID()}`,
      'x-grok-model-override': options.model,
      'x-grok-session-id': sessionId,
      'x-grok-agent-id': agentId,
    };
  }
  if (['session-title', 'auto-review', 'timeline-report'].includes(options.purpose)) {
    const scope = options.purpose === 'session-title' ? 'title-refresh' : options.purpose;
    return {
      traceparent: traceparent(),
      'x-grok-conv-id': `${scope}-${randomUUID()}`,
      'x-grok-req-id': `xai-${scope}-${randomUUID()}`,
      'x-grok-model-override': options.model,
      'x-grok-session-id': sessionId,
      'x-grok-agent-id': agentId,
    };
  }
  const turn = options.messages.reduce(
    (total, message) => total + (message.role === 'user' ? 1 : 0),
    0,
  );
  return {
    traceparent: traceparent(),
    'x-grok-conv-id': sessionId,
    'x-grok-req-id': randomUUID(),
    'x-grok-model-override': options.model,
    'x-grok-session-id': sessionId,
    'x-grok-agent-id': agentId,
    ...(turn === 0 ? {} : { 'x-grok-turn-idx': String(turn) }),
  };
}

/** Whether the base URL points at the subscription proxy host. */
function isSubscriptionProxyUrl(baseURL) {
  try {
    return new URL(baseURL).hostname === SUBSCRIPTION_PROXY_HOST;
  } catch {
    return false;
  }
}

/**
 * Assemble one request's headers. Profile headers may add deployment facts but
 * cannot overwrite protocol identity; `x-authenticateresponse` is a
 * subscription-proxy-only marker, so a custom subscription baseURL that is not
 * the proxy never carries it.
 * @param {object} profile - resolved provider profile.
 * @param {import('@deepseek-ai/dsh-llm').GenerateOptions} options - the assembled request.
 * @param {string} apiKey - resolved bearer or API key.
 * @param {string | undefined} agentId - native agent id for subscription traffic.
 * @returns the complete header map.
 */
function requestHeaders(profile, options, apiKey, agentId) {
  const identity = profile.authMode === 'grok-subscription'
    ? (() => {
      const headers = {
        ...grokBuildIdentityHeaders(profile.headers),
        ...grokBuildCallHeaders(options, agentId ?? ''),
      };
      if (!isSubscriptionProxyUrl(profile.baseURL)) delete headers['x-authenticateresponse'];
      return headers;
    })()
    : attributionHeaders();
  const required = {
    authorization: `Bearer ${apiKey}`,
    'content-type': 'application/json',
    accept: 'text/event-stream',
    'accept-encoding': 'gzip, br, deflate',
    ...identity,
  };
  const reserved = new Set(Object.keys(required).map((name) => name.toLowerCase()));
  return {
    ...Object.fromEntries(
      Object.entries(profile.headers).filter(([name]) => !reserved.has(name.toLowerCase())),
    ),
    ...required,
  };
}

/** Whether the base URL is a first-party xAI/Grok HTTPS endpoint. */
function trustedFirstPartyUrl(baseURL) {
  let url;
  try {
    url = new URL(baseURL);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  return url.hostname === SUBSCRIPTION_PROXY_HOST
    || url.hostname === 'x.ai'
    || url.hostname.endsWith('.x.ai');
}

/**
 * Add the native no-inline-citations include for backend-search models on
 * first-party endpoints; every other model or endpoint keeps the wire body
 * unchanged.
 */
function withNativeIncludes(body, profile, model) {
  const supported = model.supportsBackendSearch ?? BACKEND_SEARCH_MODELS.includes(model.id);
  if (!supported || !trustedFirstPartyUrl(profile.baseURL)) return body;
  return { ...body, include: [...(body.include ?? []), 'no_inline_citations'] };
}

/**
 * Parse one `Retry-After` header value into a positive delay in milliseconds.
 * @param {string | null} value - raw header value (delta seconds or HTTP date).
 * @returns the delay, or undefined when absent, non-positive, or unparsable.
 */
export function providerRetryAfterMs(value) {
  if (value === null) return undefined;
  if (/^\d+$/.test(value)) {
    const delay = Number(value) * 1_000;
    return Number.isFinite(delay) && delay > 0 ? delay : undefined;
  }
  const delay = Date.parse(value) - Date.now();
  return Number.isFinite(delay) && delay > 0 ? delay : undefined;
}

/** Read the provider-issued request id from one response's headers. */
function requestId(headers) {
  const value = headers.get('x-request-id')
    ?? headers.get('x-grok-request-id')
    ?? headers.get('request-id');
  return value === null || value.length === 0 ? undefined : ProviderRequestId(value);
}

/**
 * Map one non-success Responses status and error envelope to a stable Harness code.
 * @param {number} status - HTTP response status.
 * @param {{message?: string, type?: string, code?: string}} [error] - optional provider error details.
 * @param {boolean} [requestHasImages] - whether this exact attempt has images that a retry can remove.
 * @param {boolean} [retryVeto] - whether the provider explicitly marked the response non-retryable.
 * @returns the stable failure code exposed to retry and UI consumers.
 */
export function grokHttpErrorCode(status, error, requestHasImages = false, retryVeto = false) {
  if (status === 401 || status === 403) return 'AUTH';
  if (status === 426) return 'CLIENT_VERSION_REQUIRED';
  const detail = [error?.code, error?.type, error?.message].filter(Boolean).join(' ');
  if (detail.includes('subscription:free-usage-exhausted') || isQuotaExceededError(detail)) {
    return QUOTA_EXCEEDED_CODE;
  }
  if (requestHasImages && status === 413) return 'IMAGE_PAYLOAD_TOO_LARGE';
  if (requestHasImages && (status === 400 || status === 500)
    && (error?.code === 'invalid_image'
      || error?.message?.includes('Could not process image') === true
      || error?.message?.includes('.image.source.') === true)) return 'INVALID_IMAGE';
  if (status === 429) return retryVeto ? 'RETRY_VETOED' : 'RATE_LIMIT';
  if (status === 400) {
    if (isContextWindowExceededError(detail)) return CONTEXT_WINDOW_EXCEEDED_CODE;
    return 'INVALID_REQUEST';
  }
  if (status === 525 || status === 526) return `HTTP_${status}`;
  if (status >= 500) return retryVeto ? 'RETRY_VETOED' : 'SERVER';
  return `HTTP_${status}`;
}

/**
 * Resolve and validate the model-visible reasoning effort against the model's
 * declared set.
 * @param {import('@deepseek-ai/dsh-llm').GenerateOptions} options - the assembled request.
 * @param {object} profile - resolved provider profile.
 * @param {object} model - resolved model.
 * @returns the validated effort, or undefined when the model does not support reasoning.
 * @throws {import('@deepseek-ai/dsh-llm').LlmError} `UNSUPPORTED_REASONING_EFFORT` for an unsupported value.
 */
function validateEffort(options, profile, model) {
  if (options.reasoningEffort === undefined) {
    const allowed = model.reasoningEfforts;
    if (profile.reasoningConfigured && allowed.includes(profile.reasoning)) return profile.reasoning;
    if (allowed.includes(model.defaultEffort)) return model.defaultEffort;
    if (model.serverDefault) return undefined;
    return allowed.includes(profile.reasoning) ? profile.reasoning : allowed[0];
  }
  const effort = String(options.reasoningEffort);
  if (model.reasoningEfforts.some((candidate) => candidate === effort)) return effort;
  throw new LlmError(
    `Grok model "${model.id}" does not support reasoning effort "${effort}"`,
    'UNSUPPORTED_REASONING_EFFORT',
  );
}

function hasRetainedImage(messages) {
  return messages.some(message => message.content.some(block => block.type === 'image' && !block.offloaded));
}

/** Direct Grok Build-compatible Responses adapter. */
class GrokAdapter extends LlmAdapter {
  /** @param {GrokAdapterOptions} config */
  constructor(config) {
    super();
    this.#config = config;
  }

  #config;

  /** Resolve the profile owning one provider route, or fail with `NO_ADAPTER`. */
  #profileOf(profiles, provider) {
    const profile = profiles.get(provider);
    if (profile === undefined) throw new LlmError(`grok-model does not own provider "${provider}"`, 'NO_ADAPTER');
    return profile;
  }

  /** One capability view for discovery, the picker, validation and inference. */
  async #models(provider, profile, signal, credential) {
    const catalog = this.#config.catalog;
    if (!catalog || profile.modelsDeclared) return profile.models;
    const live = await catalog.list(provider, profile, signal, credential).catch(() => []);
    return this.#merge(profile, live);
  }

  #merge(profile, live) {
    if (!live.length) return profile.models;
    const merged = new Map(profile.models.map((model) => [model.id, model]));
    for (const entry of live) {
      if (!entry?.id) continue;
      const base = merged.get(entry.id) ?? fallbackModel(profile, entry.id);
      // A real subscription listing opts into backend search per model.
      // Keep the built-in offline behavior when no listing was available.
      const subscription = profile.authMode === 'grok-subscription' && isSubscriptionProxyUrl(profile.baseURL);
      merged.set(entry.id, { ...base, ...(subscription ? { supportsBackendSearch: false } : {}), ...entry });
    }
    return [...merged.values()];
  }

  /** Only expose display fields. Keep upstream request details inside the host. */
  async modelCatalog(provider, force) {
    const profile = this.#profileOf(this.#config.profiles(), provider);
    const listing = profile.modelsDeclared
      ? { entries: [], status: 'configured' }
      : await this.#config.catalog.snapshot(provider, profile, { force });
    const liveIds = new Set(listing.entries.map(model => model.id));
    const models = this.#merge(profile, listing.entries)
      .filter(model => !liveIds.size || liveIds.has(model.id))
      .map(model => ({
        id: model.id, name: model.name, input: model.input,
        contextWindow: model.contextWindow, maxTokens: model.maxTokens,
        reasoningEfforts: model.reasoningEfforts, defaultEffort: validateEffort({}, profile, model),
      }));
    return { status: listing.status, updatedAt: listing.updatedAt, models };
  }

  async discoverConfiguredModels(provider, signal) {
    const profile = this.#profileOf(this.#config.profiles(), provider);
    const models = await this.#models(provider, profile, signal);
    return models.map(({ id, name, contextWindow, maxTokens }) => ({
      id, name, contextWindow, ...(maxTokens === undefined ? {} : { maxTokens }),
    }));
  }

  async #modelOf(provider, profile, id, signal, credential) {
    const models = await this.#models(provider, profile, signal, credential);
    return models.find((candidate) => candidate.id === id) ?? fallbackModel(profile, id);
  }

  /** @override */
  providerInfo(provider) {
    return { id: provider, name: this.#config.profiles().get(provider)?.displayName ?? provider };
  }

  /** @override */
  providerRetryPolicy(provider) {
    return this.#config.profiles().get(provider)?.retryPolicy;
  }

  /** @override */
  async listModels(provider) {
    const profile = this.#profileOf(this.#config.profiles(), provider);
    return (await this.#models(provider, profile)).map((model) => modelInfo(provider, model));
  }

  /** @override */
  async resolveModel(provider, model) {
    const profile = this.#profileOf(this.#config.profiles(), provider);
    const resolved = await this.#modelOf(provider, profile, model);
    const defaultEffort = validateEffort({}, profile, resolved);
    return {
      ...modelInfo(provider, resolved),
      context: { contextWindow: resolved.contextWindow },
      ...(resolved.maxTokens === undefined ? {} : { defaultMaxTokens: resolved.maxTokens }),
      ...(resolved.reasoningEfforts.length === 0
        ? {}
        : {
          reasoning: {
            efforts: resolved.reasoningEfforts.map((effort) => ({
              id: ReasoningEffortId(effort),
              name: effort === 'xhigh' ? 'Extra High' : `${effort[0]?.toUpperCase()}${effort.slice(1)}`,
            })),
            ...(defaultEffort === undefined ? {} : { defaultEffort: ReasoningEffortId(defaultEffort) }),
          },
        }),
    };
  }

  /** @override */
  async * stream(options) {
    if (options.stop !== undefined) {
      throw new LlmError('grok-model does not support GenerateOptions.stop', 'UNSUPPORTED_OPTION');
    }
    const profile = this.#profileOf(this.#config.profiles(), options.provider);
    const apiKey = await this.#config.resolveApiKey(options.provider, profile);
    const model = await this.#modelOf(options.provider, profile, options.model, options.signal, apiKey);
    const effort = validateEffort(options, profile, model);
    const subscription = profile.authMode === 'grok-subscription';
    const agentId = subscription ? this.#config.resolveAgentId() : undefined;
    const record = subscription ? this.#config.usage?.bindRequest(apiKey) : undefined;
    if (subscription && isSubscriptionProxyUrl(profile.baseURL) && trustedFirstPartyUrl(profile.baseURL)) {
      const login = this.#config.readLogin?.();
      const accountId = login?.accessToken === apiKey ? login.userId : undefined;
      const root = options.sessionId && (this.#config.resolveRoot?.(options.sessionId) ?? options.sessionId);
      options = {
        ...options,
        accountId: typeof accountId === 'string' && /^[!-~]{1,256}$/.test(accountId) ? accountId : undefined,
        conversationGroup: root ? conversationGroup(root) : undefined,
        loopRecovery: this.#config.recovery?.begin(options),
        contextReading: this.#config.readings?.bind(options, apiKey, model),
      };
    }

    const containsImage = hasRetainedImage(options.messages);
    if (containsImage && !model.input.includes('image')) {
      throw new LlmError(`Grok model "${model.id}" does not support image input`, 'UNSUPPORTED_CONTENT');
    }
    const attachments = containsImage ? this.#config.resolveAttachments?.() : undefined;
    if (containsImage && attachments === undefined) {
      throw new LlmError('grok-model image input requires the attachment service', 'UNSUPPORTED_CONTENT');
    }

    const consumer = new AbortController();
    const upstream = options.signal === undefined
      ? consumer.signal
      : AbortSignal.any([options.signal, consumer.signal]);
    const requestDeadline = deadline(upstream, profile.timeoutMs ?? 0, REQUEST_TIMEOUT_CODE);
    let watchdog;
    try {
      watchdog = idleWatchdog(requestDeadline.signal, profile.streamIdleTimeoutMs, STREAM_IDLE_TIMEOUT_CODE);
    } catch (error) {
      requestDeadline[Symbol.dispose]();
      throw error;
    }
    const iterator = this.#responses(options, profile, model, effort, apiKey, agentId, attachments, watchdog.signal, () => {
      watchdog.pulse();
    }, record)[Symbol.asyncIterator]();
    let exhausted = false;
    try {
      for (;;) {
        const result = await watchdog.next(iterator);
        if (result.done) {
          exhausted = true;
          return;
        }
        yield result.value;
      }
    } catch (error) {
      if (timeoutOf(watchdog.signal, STREAM_IDLE_TIMEOUT_CODE) !== undefined) {
        throw new LlmError(
          `Grok stream idle timeout after ${profile.streamIdleTimeoutMs}ms`,
          'IDLE_TIMEOUT',
          { cause: error },
        );
      }
      if (timeoutOf(requestDeadline.signal, REQUEST_TIMEOUT_CODE) !== undefined) {
        throw new LlmError(`Grok request timeout after ${profile.timeoutMs}ms`, 'TIMEOUT', { cause: error });
      }
      if (options.signal?.aborted) throw new LlmError('Grok request aborted by caller', 'ABORTED', { cause: error });
      if (error instanceof LlmError) throw error;
      throw new LlmError(`Grok Responses request to ${profile.baseURL} failed`, 'TRANSPORT', { cause: error });
    } finally {
      watchdog[Symbol.dispose]();
      requestDeadline[Symbol.dispose]();
      consumer.abort('grok-model stream consumer stopped');
      if (!exhausted && iterator.return !== undefined) {
        try {
          await iterator.return();
        } catch {
          // The lifecycle signal already owns cancellation and the public outcome.
        }
      }
    }
  }

  /**
   * Stream one Responses call, continuing once when the provider completes with
   * only hosted search calls. The continuation reuses that response id so the
   * answer is grounded in the search the provider already ran.
   */
  async * #responses(options, profile, model, effort, apiKey, agentId, attachments, signal, onComment, onUsage) {
    let continueResponseId;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      for await (const chunk of this.#request(
        continueResponseId === undefined ? options : { ...options, continueResponseId },
        profile,
        model,
        effort,
        apiKey,
        agentId,
        attachments,
        signal,
        onComment,
        onUsage,
      )) {
        if (chunk?.type === 'continue-response' && attempt === 0) {
          continueResponseId = chunk.responseId;
          break;
        }
        yield chunk;
      }
      if (continueResponseId === undefined || attempt === 1) return;
    }
  }

  /** Perform one POST /responses attempt and translate its event stream. */
  async * #request(options, profile, model, effort, apiKey, agentId, attachments, signal, onComment, onUsage) {
    const configured = options.continueResponseId === undefined ? this.#config.resolveHostedTools?.() ?? [] : [];
    const hosted = model.supportsBackendSearch === false
      ? configured.filter(tool => tool.wireName !== 'web_search' && tool.wireName !== 'x_search')
      : configured;
    const wireId = model.variants?.get(effort) ?? model.target ?? model.id;
    const firstParty = profile.authMode === 'grok-subscription' && trustedFirstPartyUrl(profile.baseURL);
    const main = firstParty && options.purpose === undefined && !options.continueResponseId;
    const recovery = main ? options.loopRecovery : undefined;
    const images = new Map();
    const reader = attachments === undefined ? undefined : {
      readImage(ref) {
        if (!images.has(ref)) images.set(ref, attachments.readImage(ref));
        return images.get(ref);
      },
    };
    const encode = async messages => {
      const serialized = await serializeGrokRequest({
        ...options, messages, reasoningEffort: effort === undefined ? undefined : ReasoningEffortId(effort),
      }, effort, reader, hosted, model.reasoningSummary);
      const body = withNativeIncludes(serialized, profile, model);
      if (firstParty && options.sessionId && (options.purpose === undefined || options.purpose === 'compaction')) {
        body.prompt_cache_key = String(options.sessionId);
      }
      if (main) {
        // The host may have lowered this cap to fit a long prompt.
        if (model.maxTokens !== undefined) body.max_output_tokens ??= model.maxTokens;
        if (model.temperature !== undefined) body.temperature ??= model.temperature;
        if (model.topP !== undefined) body.top_p = model.topP;
        if (model.streamToolCalls && body.tools) body.stream_tool_calls = true;
      }
      if (recovery?.retry) {
        const reminder = 'The last reasoning attempt repeated itself. Change approach and finish the task without repeating the same steps.';
        if (body.input[0]?.role === 'system') body.input[0].content += '\n\n' + reminder;
        else body.input.unshift({ type: 'message', role: 'system', content: reminder });
      }
      // Replay belongs to the selected model. Only route the variant on the wire.
      body.model = wireId;
      return JSON.stringify(body);
    };
    const encoded = await encode(options.messages);
    if (!options.continueResponseId) await fitImageBudget(encoded, model.maxRequestBytes, options.messages, encode);
    const headers = requestHeaders(profile, { ...options, model: wireId }, apiKey, agentId);
    if (firstParty && isSubscriptionProxyUrl(profile.baseURL)) {
      if (options.conversationGroup) headers['x-grok-conv-group-id'] = options.conversationGroup;
      if (options.accountId && options.purpose !== 'session-title') headers['x-grok-user-id'] = options.accountId;
      if (main) Object.assign(headers, compactionHeaders(model, options.messages));
    }
    if (recovery?.detected) {
      headers['x-grok-doom-loop-check'] = '1024';
      headers['x-grok-exact-repetition-check'] = '64';
    }
    const observe = main
      ? this.#config.catalog?.observe?.(options.provider, profile, model, apiKey, wireId) : undefined;
    const url = `${profile.baseURL}/responses`;
    let response;
    try {
      const requestFetch = this.#config.requestFetch ?? globalThis.fetch;
      response = await requestFetch(url, {
        method: 'POST',
        headers,
        body: encoded,
        signal,
      });
    } catch (error) {
      if (signal.aborted) throw error;
      const detail = error instanceof Error && error.message.length > 0 ? `: ${error.message}` : '';
      throw new LlmError(`Grok Responses request to ${url} failed${detail}`, 'TRANSPORT', { cause: error });
    }

    // Grok can also report a new limit on a context overflow.
    if (response.ok || response.status === 400 || response.status === 413) {
      try { observe?.(response.headers); } catch { /* optional metadata */ }
    }
    if (!response.ok) {
      let parsed;
      try {
        const text = await response.text();
        if (text.length > 0) parsed = JSON.parse(text);
      } catch {
        // The status remains authoritative when a gateway returns an empty or malformed body.
      }
      // The subscription proxy can send a flat { code, message } error.
      const providerError = typeof parsed?.error === 'string'
        ? { code: parsed.code, type: parsed.error, message: parsed.message }
        : parsed?.error ?? parsed;
      const message = providerError?.message
        ?? parsed?.message
        ?? `Grok API error (HTTP ${response.status})`;
      const delay = providerRetryAfterMs(response.headers.get('retry-after'));
      const id = requestId(response.headers);
      const requestHasImages = !options.continueResponseId && hasRetainedImage(options.messages);
      // DSH owns the durable offload and subsequent retry. Without a declared
      // size limit, advance by only the oldest image on a byte-size rejection.
      if (requestHasImages && (response.status === 413
        || (response.status === 400 && ['413', 'payload_too_large', 'request_too_large'].includes(providerError?.code)))) {
        throw offloadError(1);
      }
      const retryVeto = response.headers.get('x-should-retry')?.toLowerCase() === 'false';
      throw new LlmError(message, grokHttpErrorCode(
        response.status,
        providerError,
        requestHasImages,
        retryVeto,
      ), {
        status: response.status,
        ...(delay === undefined ? {} : { providerRetryAfterMs: delay }),
        ...(id === undefined ? {} : { requestId: id }),
      });
    }
    if (response.body === null) throw new LlmError('Grok API returned no response body', 'EMPTY_RESPONSE');
    const contentType = response.headers.get('content-type');
    if (contentType !== null && !contentType.toLowerCase().includes('text/event-stream')) {
      await response.body.cancel();
      throw new LlmError(`Grok API returned ${contentType} instead of text/event-stream`, 'PROTOCOL');
    }
    const translated = translateGrokResponses(parseGrokSse(response.body, onComment), {
      onUsage,
      onLoop: recovery?.detected,
      onContext: options.contextReading,
      requestHasImages: !options.continueResponseId && hasRetainedImage(options.messages),
    });
    // Auto review accepts only reasoning blocks followed by one JSON text block.
    yield* options.purpose === 'auto-review' ? autoReviewDecisionStream(translated) : translated;
  }
}

/**
 * Build one Grok Responses adapter bound to its lifecycle dependencies.
 * @param {GrokAdapterOptions} config - profiles, credential and tool resolvers, and transport.
 * @returns the adapter instance ready for `registerAdapter`.
 */
export function createGrokAdapter(config) {
  return new GrokAdapter(config);
}
