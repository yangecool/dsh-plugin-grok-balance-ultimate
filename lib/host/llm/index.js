/**
 * Grok LLM adapter module tree for dsh-plugin-grok-balance-ultimate.
 *
 * Ported from grok-harness `@grok-harness/model` (adapter, stream, sse,
 * serialize, config, discovery, plugin wiring) as plain ESM JavaScript.
 *
 * Uses DSH's public request lifecycle for recovery and the plugin's shared
 * proxy-aware fetch for inference and model discovery.
 *
 * @module ./llm/index.js
 */

export {
  API_BASE_URL,
  BUILT_IN_MODELS,
  DEFAULT_API_KEY_ENV,
  DEFAULT_CONTEXT_WINDOW,
  DEFAULT_MAX_TOKENS,
  DEFAULT_STREAM_IDLE_TIMEOUT_MS,
  GROK_AUTHENTICATE_RESPONSE,
  GROK_BUILD_CLIENT_VERSION,
  GROK_CLIENT_IDENTIFIER,
  GROK_MODALITIES,
  GROK_REASONING_EFFORTS,
  GROK_REASONING_SUMMARIES,
  GROK_TOKEN_AUTH,
  SUBSCRIPTION_BASE_URL,
  SUBSCRIPTION_PROXY_HOST,
} from './constants.js';
export { createGrokAdapter, grokHttpErrorCode, providerRetryAfterMs } from './adapter.js';
export { createRemoteCatalog, readListing } from './catalog.js';
export { Config, assertServiceable, resolveProfiles } from './config.js';
export { discoverModels } from './discovery.js';
export { configuredHostedTools, createLlmModule, DEFAULT_HOSTED_TOOLS } from './module.js';
export { grokReplayEnvelope, readGrokReplayState } from './replay.js';
export { resolveGrokReasoningEffort, serializeGrokRequest } from './serialize.js';
export { GROK_DONE, GROK_DOOM_LOOP_EVENT, parseGrokSse } from './sse.js';
export { autoReviewDecisionStream, mapGrokUsage, translateGrokResponses } from './stream.js';
