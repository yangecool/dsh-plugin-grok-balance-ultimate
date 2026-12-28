/** Exercise the model picker and the actual Responses body against the same fixtures. */
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  Config, configuredHostedTools, createGrokAdapter, createRemoteCatalog, grokReplayEnvelope,
  readListing, resolveProfiles,
} from '../../../lib/host/llm/index.js';
import { sanitizeConfig } from '../../../lib/host/store.js';
import { completedText, collectStream, recordingFetch, sseResponse, userMessage } from './helpers.mjs';

const base = {
  provider: 'grok', model: 'fixture', sessionId: 'main-session',
  messages: [userMessage('hello')],
};

function fixture(data, profile = {}, config = {}) {
  const raw = Config({ providers: { grok: { authMode: 'grok-subscription', ...profile } } });
  const profiles = resolveProfiles(raw.providers.get());
  const { fetch, calls } = recordingFetch((url) => url.endsWith('/models')
    ? Response.json({ data }) : sseResponse(completedText('ok')));
  const resolveBearer = async () => 'fixture';
  const adapter = createGrokAdapter({
    profiles: () => profiles,
    catalog: createRemoteCatalog({ fetch, resolveBearer }),
    resolveApiKey: resolveBearer,
    resolveAgentId: () => 'agent',
    resolveHostedTools: () => configuredHostedTools(sanitizeConfig(config)),
    requestFetch: fetch,
  });
  async function post(options = {}) {
    await collectStream(adapter, { ...base, ...options });
    return JSON.parse(calls.at(-1).init.body);
  }
  return { adapter, post, calls };
}

test('future model metadata reaches the picker and wire, with routed variants and logical replay', async () => {
  const { adapter, post, calls } = fixture([{
    modelId: 'fixture', name: 'Test model', _meta: { totalContextTokens: 123456 },
    inputModalities: ['text'], maxCompletionTokens: 1234, supportsBackendSearch: true,
    reasoningEfforts: ['minimal', { value: 'medium', default: true }, 'high', 'max', 'invalid', 'max'],
    variants: [{ effort: 'medium', model_id: 'fixture-balanced' }], baseUrl: 'https://ignored.invalid',
  }]);
  assert.deepEqual((await adapter.listModels('grok')).at(-1).inputModalities, ['text']);
  const info = await adapter.resolveModel('grok', 'fixture');
  assert.equal(info.context.contextWindow, 123456);
  assert.equal(info.defaultMaxTokens, 1234);
  assert.equal(info.reasoning.defaultEffort, 'medium');
  assert.deepEqual(info.reasoning.efforts.map(e => e.id), ['minimal', 'medium', 'high', 'max']);
  const item = { type: 'reasoning', encrypted_content: 'fixture', summary: [] };
  const body = await post({ messages: [{
    role: 'assistant', content: [{ type: 'reasoning', text: '' }],
    source: { kind: 'model', provider: 'grok', model: 'fixture',
      replayState: grokReplayEnvelope([{ type: 'reasoning', item }], 'r') },
  }, userMessage('continue')] });
  assert.deepEqual(body.input[0], item);
  assert.equal(body.reasoning.effort, 'medium');
  assert.equal(body.model, 'fixture-balanced');
  assert.ok(body.include.includes('no_inline_citations'));
  assert.equal(calls.at(-1).url, 'https://cli-chat-proxy.grok.com/v1/responses');
  assert.equal(calls.at(-1).init.headers['x-grok-model-override'], body.model);
  assert.equal((await post({ reasoningEffort: 'max' })).model, 'fixture');
  await assert.rejects(post({ reasoningEffort: 'low' }), { code: 'UNSUPPORTED_REASONING_EFFORT' });
  assert.equal(calls.filter(c => c.url.endsWith('/models')).length, 1);
});

test('a known model gets updated limits and can leave the default to the server', async () => {
  const model = 'grok-4.6';
  const { adapter, post } = fixture([{
    id: model, contextWindows: [0, 200000, 300000], supportsBackendSearch: false,
    capabilities: { reasoning_effort: ['none', 'high'], default_reasoning_effort: null },
  }]);
  const info = await adapter.resolveModel('grok', model);
  assert.equal(info.context.contextWindow, 200000);
  assert.equal(info.reasoning.defaultEffort, undefined);
  const body = await post({ model });
  assert.equal(body.reasoning, undefined);
  assert.equal(body.include, undefined);
  assert.equal((await post({ model, reasoningEffort: 'none' })).reasoning.effort, 'none');
});

test('live profile defaults and explicit choices respect a restricted effort menu', async () => {
  const data = [{ id: 'fixture', capabilities: { reasoning_effort: ['low', 'high'], default_reasoning_effort: 'low' } }];
  assert.equal((await fixture(data).post()).reasoning.effort, 'low');
  assert.equal((await fixture(data, { reasoning: 'HIGH' }).post()).reasoning.effort, 'high');
  const restricted = fixture([{ id: 'fixture', reasoning_efforts: ['medium'] }]);
  assert.equal((await restricted.post()).reasoning.effort, 'medium');
  assert.equal((await fixture([{ id: 'fixture', supportsReasoningEffort: false }]).post()).reasoning, undefined);
});

test('manual models do not load the live listing and support disabled, single and extended efforts', async () => {
  for (const [reasoningEfforts, expected] of [[false, undefined], [{ medium: 'medium' }, 'medium'], [{ max: 'max' }, 'max']]) {
    const { adapter, post, calls } = fixture([{ id: 'fixture', reasoningEfforts: ['low'] }],
      { models: [{ id: 'fixture', reasoningEfforts }] });
    assert.equal((await adapter.resolveModel('grok', 'fixture')).reasoning?.defaultEffort, expected);
    const body = await post();
    assert.equal(body.reasoning?.effort, expected);
    if (!expected) assert.equal(body.include, undefined);
    assert.equal(calls.length, 1);
  }
});

test('do not list non-text outputs or incompatible transports as Responses chat models', () => {
  assert.deepEqual(readListing({ data: [
    { id: 'blank\r\n' + 'bad' }, { id: 'voice', input_modalities: ['audio'] },
    { id: 'art', output_modalities: ['image'] }, { id: 'other', api_backend: 'messages' },
    { id: 'text', input_modalities: ['text', 'audio'] },
  ] }), [{ id: 'text', input: ['text'] }]);
});

test('offloaded images survive as text with no attachment service, retained images still require support', async () => {
  const { post } = fixture([{ id: 'fixture', input_modalities: ['text'] }]);
  const image = { type: 'image', attachment: { attachmentId: 'sha256:example' }, offloaded: true };
  const messages = [{ role: 'user', content: [image] }];
  const body = await post({ messages });
  assert.match(body.input[0].content, /image omitted.*sha256:example/);
  assert.equal(messages[0].content[0], image);
  await assert.rejects(post({ messages: [{ role: 'user', content: [{ ...image, offloaded: false }] }] }),
    { code: 'UNSUPPORTED_CONTENT' });
});

test('hosted tools change per request without disturbing local tools or silently enabling cloud execution', async () => {
  const config = {};
  const { post } = fixture([], {}, config);
  const tools = [{ name: 'read', parameters: { type: 'object' } }];
  assert.deepEqual((await post({ tools })).tools.map(t => t.type), ['function', 'web_search']);
  config.webSearchEnabled = false;
  assert.deepEqual((await post()).tools, [{ type: 'web_search' }]);
  config.hostedWebSearchEnabled = false;
  assert.equal((await post()).tools, undefined);
  config.xSearchEnabled = true;
  config.codeInterpreterEnabled = 'true';
  assert.deepEqual((await post()).tools, [{ type: 'x_search' }]);
  config.codeInterpreterEnabled = true;
  assert.deepEqual((await post({ tools })).tools.map(t => t.type), ['function', 'x_search', 'code_interpreter']);
});

test('compaction keeps the tool prefix and cache key, auxiliary calls are isolated and text-only', async () => {
  const { post, calls } = fixture([]);
  const main = await post();
  const compact = await post({ purpose: 'compaction' });
  assert.equal(main.prompt_cache_key, base.sessionId);
  assert.equal(compact.prompt_cache_key, main.prompt_cache_key);
  assert.deepEqual(compact.tools, main.tools);
  assert.equal(compact.tool_choice, 'none');
  for (const purpose of ['session-title', 'timeline-report']) {
    const aux = await post({ purpose, tools: [{ name: 'read' }] });
    assert.equal(aux.tools, undefined);
    assert.equal(aux.prompt_cache_key, undefined);
    assert.notEqual(calls.at(-1).init.headers['x-grok-conv-id'], base.sessionId);
  }
  assert.equal((await fixture([], { authMode: 'api-key' }).post()).prompt_cache_key, undefined);
  assert.equal((await fixture([], { baseURL: 'https://example.invalid/v1' }).post()).prompt_cache_key, undefined);
});

test('catalog does not leak a successful listing through credential rotation, failure or logout', async () => {
  let bearer = 'one';
  const profile = { authMode: 'api-key', baseURL: 'https://test.invalid' };
  const catalog = createRemoteCatalog({
    resolveBearer: async () => bearer,
    fetch: async () => bearer === 'two' ? new Response('', { status: 503 }) : Response.json({ data: [{ id: bearer }] }),
  });
  assert.deepEqual(await catalog.list('grok', profile), [{ id: 'one' }]);
  bearer = 'two';
  assert.deepEqual(await catalog.list('grok', profile), []);
  bearer = 'three';
  assert.deepEqual(await catalog.list('grok', profile), [{ id: 'three' }]);
  bearer = undefined;
  assert.deepEqual(await catalog.list('grok', profile), []);
});

test('Grok hosted web search and the DSH provider remain independent after upgrading old settings', async () => {
  const config = { webSearchEnabled: false };
  const { post } = fixture([], {}, config);
  const tools = ['web_search', 'web_fetch', 'bash'].map(name => ({ name, parameters: { type: 'object' } }));
  const request = { system: 'Original DSH instructions', tools };
  const native = await post(request);
  assert.deepEqual(native.tools.map(t => t.name ?? t.type), ['web_fetch', 'bash', 'web_search']);
  assert.equal(native.input[0].content, request.system);
  config.hostedWebSearchEnabled = false;
  for (const enabled of [true, false]) {
    config.webSearchEnabled = enabled;
    const local = await post(request);
    assert.deepEqual(local.tools.map(t => t.name), ['web_search', 'web_fetch', 'bash']);
    assert.ok(local.tools.every(t => t.type === 'function'));
  }
  config.xSearchEnabled = true;
  const withX = await post(request);
  assert.match(withX.input[0].content, /Original DSH instructions.*x_search/s);
  assert.doesNotMatch(withX.input[0].content, /code_interpreter/);
  const report = await post({ ...request, purpose: 'timeline-report' });
  assert.equal(report.input[0].content, request.system);
  assert.equal(report.tools, undefined);
});
