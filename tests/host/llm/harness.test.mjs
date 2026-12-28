/** Captured Grok 1.0.116 shapes, served offline. No native credentials or network. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Readable } from 'node:stream';
import { Context } from '@deepseek-ai/cordis';
import LlmService from '@deepseek-ai/dsh-llm';
import {
  Config, createGrokAdapter, createLlmModule, createRemoteCatalog, DEFAULT_HOSTED_TOOLS,
  grokReplayEnvelope, readListing, resolveProfiles, SUBSCRIPTION_BASE_URL, translateGrokResponses,
} from '../../../lib/host/llm/index.js';
import { createContextReadings, rootSession } from '../../../lib/host/llm/context.js';
import { createLoopRecovery } from '../../../lib/host/llm/recovery.js';
import { registerRoutes } from '../../../lib/host/routes.js';
import { collectStream, completedText, recordingFetch, rejectedStream, sseResponse, userMessage } from './helpers.mjs';

const provider = 'grok';
const model = 'fixture';
const sessionId = '01a2ba4a-5104-78f2-8fc7-83bbe53359f6';
const login = { accessToken: 'local-only', userId: 'test-user', principalId: 'first' };
const base = { provider, model, sessionId, messages: [userMessage('hello')] };
const system = text => ({ role: 'system', source: { kind: 'system-prompt' }, content: [{ type: 'text', text }] });
const tool = name => ({ name, description: name, parameters: { type: 'object' } });
const profile = { authMode: 'grok-subscription', baseURL: SUBSCRIPTION_BASE_URL };
const usage = { input_tokens: 1000, output_tokens: 30, total_tokens: 1030,
  input_tokens_details: { cached_tokens: 750 }, context_details: { input_tokens: 100, output_tokens: 7 } };
const detector = { type: 'response.doom_loop_check', doom_loop_check: { triggers: ['tail_repetition:8@thinking'] } };

function fixture({ listing = {}, respond, config = {}, readLogin = () => login, onChange } = {}) {
  const profiles = resolveProfiles(Config({ providers: { grok: { ...profile, ...config } } }).providers.get());
  const { fetch, calls } = recordingFetch((url, init) => url.endsWith('/models')
    ? Response.json({ data: [{ id: model, ...listing }] })
    : respond?.(init) ?? sseResponse(completedText('ok')));
  const resolveBearer = async () => readLogin()?.accessToken;
  const catalog = createRemoteCatalog({ fetch, resolveBearer, readLogin, onChange });
  const readings = createContextReadings(readLogin, () => 123);
  const recovery = createLoopRecovery();
  let reads = 0;
  const adapter = createGrokAdapter({
    profiles: () => profiles, catalog, readings, recovery, readLogin,
    resolveApiKey: resolveBearer, resolveAgentId: () => 'agent',
    resolveHostedTools: () => DEFAULT_HOSTED_TOOLS, requestFetch: fetch,
    resolveAttachments: () => ({ readImage(ref) { reads++; return { ref, data: Buffer.alloc(3000) }; } }),
  });
  const post = async options => {
    const chunks = await collectStream(adapter, { ...base, ...options });
    const init = calls.findLast(c => c.url.endsWith('/responses')).init;
    return { chunks, body: JSON.parse(init.body), headers: init.headers };
  };
  return { adapter, post, calls, readings, recovery, reads: () => reads };
}

test('only the complete stock Chat system persona changes, retaining web tools and custom prompts', async () => {
  const { post } = fixture({ listing: { supportsBackendSearch: true } });
  const text = '该助手为DeepSeek，由深度求索公司创造。';
  const messages = [system(text), userMessage(text)];
  const tools = ['web_search', 'web_fetch'].map(tool);
  const { body } = await post({ messages, tools });
  assert.equal(body.input[0].content, '你是由 xAI 开发的 Grok 助手。');
  assert.equal(body.input[1].content, text);
  assert.equal(messages[0].content[0].text, text);
  assert.deepEqual(body.tools.map(t => t.name ?? t.type), ['web_fetch', 'web_search']);
  for (const other of [system(text + ' preserve me'), { ...system(text), source: undefined }]) {
    const custom = (await post({ messages: [other, userMessage(text)] })).body;
    assert.equal(custom.input[0].content, other.content[0].text);
  }
});

test('PTC, minimal and empty tool lists keep the DSH boundary. MCP tools follow the current registry', async () => {
  const { post } = fixture();
  for (const name of ['run_code', 'read_image']) {
    const { body } = await post({ tools: [tool(name)] });
    assert.deepEqual(body.tools, [{ type: 'function', ...tool(name) }]);
    assert.equal(body.input.length, 1);
  }
  assert.equal((await post({ tools: [] })).body.tools, undefined);
  const loader = tool('mcp__docs__load_tools');
  const read = tool('mcp__docs__read');
  for (const tools of [[loader], [loader, read], [loader]]) {
    const { body } = await post({ tools });
    assert.deepEqual(body.tools.filter(t => t.type === 'function').map(t => t.name), tools.map(t => t.name));
  }
});

test('1.0.116 sampling, account and conversation fields are scoped to the official route', async () => {
  const listing = { reasoning_summary: 'detailed', temperature: 0.5, top_p: 0.75, streamToolCalls: true,
    compactionsRemaining: true, compactionAtTokens: 180000 };
  const { post } = fixture({ listing });
  const { body, headers } = await post();
  assert.equal(headers['x-grok-conv-group-id'], 'f93a5fd3-4882-567f-ad87-5534009ff00d');
  assert.equal(headers['x-grok-user-id'], login.userId);
  assert.equal(headers['x-compactions-remaining'], '1');
  assert.equal(headers['x-compaction-at'], '180000');
  assert.equal(body.reasoning.summary, 'detailed');
  assert.equal(body.stream_tool_calls, true);
  assert.equal(body.temperature, 0.5);
  assert.equal(body.top_p, 0.75);
  const after = await post({ temperature: 0, messages: [{ ...userMessage('checkpoint'), source: { kind: 'compact-checkpoint' } }] });
  assert.equal(after.headers['x-compactions-remaining'], '0');
  assert.equal(after.headers['x-compaction-at'], undefined);
  assert.equal(after.body.temperature, 0);
  const title = await post({ purpose: 'session-title' });
  assert.equal(title.headers['x-grok-user-id'], undefined);
  assert.equal(title.body.temperature, undefined);
  assert.equal(title.body.stream_tool_calls, undefined);
  for (const config of [{ baseURL: 'https://example.invalid/v1' }, { authMode: 'api-key' }]) {
    const other = await fixture({ config, listing }).post();
    for (const name of ['x-grok-user-id', 'x-grok-conv-group-id', 'x-compactions-remaining']) {
      assert.equal(other.headers[name], undefined);
    }
  }
  const bad = { id: model, temperature: -4, top_p: 12, reasoningSummary: 'invalid',
    streamToolCalls: 'true', compactionAtTokens: 'true', maxRequestBytes: -3 };
  assert.deepEqual(readListing({ data: [bad] }), [{ id: model }]);
});

test('conversation groups follow active subagent parents only, and break cycles', () => {
  const parents = new Map();
  const header = (origin, parentSession) => ({ session: { header: { origin, parentSession } } });
  parents.set('child', header('subagent', 'parent'));
  parents.set('parent', header('subagent', 'root'));
  parents.set('root', header('fork', 'older'));
  assert.equal(rootSession(parents, 'child'), 'root');
  parents.set('root', header('subagent', 'parent'));
  assert.equal(rootSession(parents, 'child'), 'child');
  assert.equal(rootSession(undefined, 'child'), 'child');
});

test('limits and changed ETag refresh together, no downgrade, recursion or mutation of explicit models', async () => {
  let changes = 0;
  const headers = { 'x-models-etag': 'new', 'x-grok-context-window': '240000', 'x-grok-max-completion-tokens': '4096' };
  const options = { listing: { contextWindow: 120000, maxTokens: 128 },
    respond: () => sseResponse(completedText('ok'), { headers }), onChange: () => { changes++; } };
  const { adapter, post, calls } = fixture(options);
  await post();
  const updated = await adapter.resolveModel(provider, model);
  assert.equal(updated.context.contextWindow, 240000);
  assert.equal(updated.defaultMaxTokens, 4096);
  headers['x-grok-context-window'] = '90000';
  headers['x-grok-max-completion-tokens'] = '3e5';
  await post();
  assert.equal((await adapter.resolveModel(provider, model)).context.contextWindow, 240000);
  assert.equal(calls.filter(c => c.url.endsWith('/models')).length, 2);
  assert.equal(changes, 1);
  const manual = fixture({ ...options, config: { models: [{ id: model, contextWindow: 16384 }] } });
  await manual.post();
  assert.equal(manual.calls.length, 1);
  assert.equal((await manual.adapter.resolveModel(provider, model)).context.contextWindow, 16384);
});

test('late response metadata is ignored after an account switch, list refresh or disposal', async () => {
  let active = login;
  let calls = 0;
  const catalog = createRemoteCatalog({
    fetch: async () => { calls++; return Response.json({ data: [{ id: model, contextWindow: 512 }] }); },
    readLogin: () => active, resolveBearer: async () => active.accessToken,
  });
  const watch = async () => catalog.observe(provider, profile, (await catalog.list(provider, profile))[0], active.accessToken, model);
  const headers = new Headers({ 'x-grok-context-window': '9999', 'x-models-etag': 'other' });
  const first = await watch();
  await catalog.snapshot(provider, profile, { force: true });
  first(headers);
  const second = await watch();
  active = { accessToken: 'changed', userId: 'other' };
  second(headers);
  const third = await watch();
  catalog.close();
  third(headers);
  assert.equal(calls, 3);
});

test('context reading stays separate from aggregate billed tokens and auxiliary requests', async () => {
  const { post, readings } = fixture({ listing: { contextWindow: 200000 }, respond() {
    const events = completedText('ok');
    events[0].response.usage = usage;
    return sseResponse(events);
  } });
  const { chunks } = await post();
  assert.deepEqual(chunks.find(c => c.type === 'usage').usage,
    { inputTokens: 250, cacheReadTokens: 750, outputTokens: 30, totalTokens: 1030 });
  assert.deepEqual(readings.read(sessionId, model), { tokens: 107, window: 200000, at: 123 });
  await post({ purpose: 'compaction', sessionId: 'summary' });
  assert.equal(readings.read('summary', model), null);
});

test('context cache requires a full context_details pair and isolates account, session, model and out-of-order results', () => {
  let now = 1;
  let active = login;
  const cache = createContextReadings(() => active, () => now);
  const bind = () => cache.bind(base, login.accessToken, { id: model, contextWindow: 8192 });
  const old = bind();
  bind()(usage);
  old({ context_details: { input_tokens: 800, output_tokens: 1 } });
  assert.equal(cache.read(sessionId, model).tokens, 107);
  assert.equal(cache.read('other', model), null);
  assert.equal(cache.read(sessionId, 'different'), null);
  active = { ...login, principalId: 'second' };
  assert.equal(cache.read(sessionId, model), null);
  active = login;
  now += 86400000;
  assert.equal(cache.read(sessionId, model), null);
  bind()(usage);
  bind()({ context_details: { input_tokens: 3 } });
  assert.equal(cache.read(sessionId, model), null);
  bind()(usage);
  cache.clear();
  assert.equal(cache.read(sessionId, model), null);
});

test('context route is owner-only, POST-only and bounded', async () => {
  let handler;
  const dispose = registerRoutes({ webServer: { register(r) {
    if (r.path.endsWith('/context')) handler = r.handler;
    return () => {};
  } }, contextReading: (id, name) => id === sessionId && name === model ? { tokens: 3 } : null });
  async function send(body, method = 'POST', kind = 'owner') {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    const res = { writeHead(status) { this.status = status; }, end(data) { this.data = data; } };
    await handler(Object.assign(req, { method }), res, { principal: { kind } });
    return res;
  }
  assert.equal((await send({}, 'POST', 'guest')).status, 403);
  assert.equal((await send({}, 'GET')).status, 405);
  assert.equal((await send({ sessionId, model: [] })).status, 400);
  assert.equal((await send({ sessionId: 'a'.repeat(513), model })).status, 400);
  assert.deepEqual(JSON.parse((await send({ sessionId, model })).data), { data: { tokens: 3 } });
  dispose();
});

test('request size preflight projects exactly the oldest images, without network, duplicate reads or history edits', async () => {
  const messages = [{ role: 'user', content: [1, 2, 3].map(n => ({ type: 'image',
    attachment: { attachmentId: 'id-' + n, mediaType: 'image/png' } })) }];
  const listing = { inputModalities: ['image', 'text'], maxRequestBytes: 6000 };
  const { adapter, calls, reads } = fixture({ listing });
  const failure = await rejectedStream(adapter, { ...base, messages });
  assert.equal(failure.code, 'IMAGE_OFFLOAD_REQUIRED');
  assert.equal(failure.failure.offloadImages, 2);
  assert.equal(reads(), 3);
  assert.equal(calls.length, 1);
  assert.ok(messages[0].content.every(m => m.offloaded === undefined));
  const text = await rejectedStream(adapter, { ...base, messages: [userMessage('汉'.repeat(2500)), ...messages] });
  assert.equal(text.code, 'CONTEXT_WINDOW_EXCEEDED');
  assert.equal(calls.length, 1);
});

test('only byte-size rejections with retained images ask DSH to offload', async () => {
  const messages = [{ role: 'user', content: [{ type: 'image', attachment: { mediaType: 'image/jpeg' } }] }];
  const { adapter } = fixture({ listing: { inputModalities: ['image', 'text'] },
    respond: () => new Response(null, { status: 413 }) });
  assert.equal((await rejectedStream(adapter, { ...base, messages })).failure.offloadImages, 1);
  assert.equal((await rejectedStream(adapter, base)).failure.offloadImages, undefined);
});

test('a Grok thinking loop is retryable once through the DSH service, with no changes to logged messages', async () => {
  const ctx = new Context();
  await ctx.plugin(LlmService);
  const signal = new AbortController().signal;
  const messages = [system('Custom'), ...base.messages];
  const options = { ...base, signal, messages };
  const { fetch, calls } = recordingFetch(url => url.endsWith('/models')
    ? Response.json({ data: [{ id: model }] }) : sseResponse([detector, ...completedText('recovered')]));
  const mod = createLlmModule({ oauth: { resolveAccessToken: async () => login.accessToken },
    fetch, readLogin: () => login, agentId: () => 'test' });
  try {
    mod.apply(ctx, Config({ providers: { grok: profile } }));
    const llm = ctx.get('llm');
    const first = await collectStream(llm, options);
    const reason = first.at(-1).reason;
    assert.equal(reason?.failure?.code, 'GROK_REASONING_LOOP');
    assert.equal(calls.at(-1).init.headers['x-grok-doom-loop-check'], '1024');
    const finish = (id, route) => ctx.waterfall('agent/request-finish', {
      signal, agent: { session: { id } }, config: { provider: route, model }, reason,
    }, async () => undefined);
    assert.equal(await finish(sessionId, 'other'), undefined);
    assert.equal(await finish('other', provider), undefined);
    assert.deepEqual(await finish(sessionId, provider), { kind: 'retry' });
    assert.equal(await finish(sessionId, provider), undefined);
    assert.equal((await collectStream(llm, options)).at(-1).reason.kind, 'stop');
    assert.equal(calls.at(-1).init.headers['x-grok-doom-loop-check'], undefined);
    assert.match(JSON.parse(calls.at(-1).init.body).input[0].content, /Change approach/);
    assert.equal(messages[0].content[0].text, 'Custom');
    await collectStream(llm, options);
    assert.equal(JSON.parse(calls.at(-1).init.body).input[0].content, 'Custom');
  } finally { mod.handle.dispose(); await ctx.fiber.dispose(); }
});

test('no detector retry after answer, tool or hosted progress, or for a weak signal', async () => {
  for (const event of [
    { type: 'response.output_text.delta', output_index: 0, delta: 'o' },
    { type: 'response.web_search_call.in_progress', output_index: 0 },
    { type: 'response.output_item.added', output_index: 0, item: { type: 'function_call', name: 'write', call_id: 'call' } },
    { type: 'response.output_item.added', output_index: 0, item: { type: 'code_interpreter_call' } },
    ...['tail_repetition:8@response', 'tail_repetition:65@thinking', 'low_logprob@thinking', null]
      .map(label => ({ type: detector.type, doom_loop_check: { triggers: [label] } })),
  ]) {
    const frames = event.type === detector.type ? [event] : [event, detector];
    let attempts = 0;
    const iterator = translateGrokResponses(frames.map(x => JSON.stringify(x)), { onLoop: () => { attempts++; } });
    await assert.rejects(async () => { for await (const _ of iterator) { /* truncated stream */ } });
    assert.equal(attempts, 0);
  }
});

test('historical reasoning parts missing a wire type are repaired without rewriting DSH history', async () => {
  const item = { type: 'reasoning', status: 'completed', encrypted_content: 'opaque',
    content: [{ text: 'example' }, { type: 'custom', text: 'unchanged' }] };
  const replayState = grokReplayEnvelope([{ type: 'reasoning', item }], 'test');
  const history = { role: 'assistant', content: [{ type: 'reasoning', text: '' }],
    source: { kind: 'model', provider, model, replayState } };
  const { body } = await fixture().post({ messages: [history, userMessage('continue')] });
  assert.equal(body.input[0].content[0].type, 'reasoning_text');
  assert.equal(body.input[0].content[1].type, 'custom');
  assert.equal(body.input[0].status, undefined);
  assert.equal(replayState.blocks[0].item.content[0].type, undefined);
});

test('a lowered DSH cap and an empty host registry override model defaults', async () => {
  const { post } = fixture({ listing: { maxCompletionTokens: 30000, stream_tool_calls: false } });
  const { body } = await post({ maxTokens: 800, toolHistory: { tools: [], updates: [] } });
  assert.equal(body.tools, undefined);
  assert.equal(body.max_output_tokens, 800);
  const normal = await post();
  assert.equal(normal.body.stream_tool_calls, undefined);
  assert.equal(normal.body.max_output_tokens, 30000);
});

test('cancelled turns and auxiliary calls are never restarted', async () => {
  const recovery = createLoopRecovery();
  const controller = new AbortController();
  const options = { ...base, signal: controller.signal, toolHistory: {} };
  assert.equal(recovery.begin({ ...options, purpose: 'compaction' }), undefined);
  const attempt = recovery.begin(options);
  assert.throws(attempt.detected, { code: 'GROK_REASONING_LOOP' });
  controller.abort();
  assert.equal(await recovery.finish({ signal: controller.signal }, async () => 'pass'), 'pass');
  assert.equal(recovery.begin(options), undefined);
});

test('1.0.116 retains the DSH web_search function when a live listing omits or disables backend search', async () => {
  const tools = ['web_search', 'web_fetch', 'bash'].map(tool);
  for (const listing of [{}, { supportsBackendSearch: false }, { _meta: { supportsBackendSearch: false } }]) {
    const { post } = fixture({ listing });
    const { body } = await post({ tools });
    assert.deepEqual(body.tools.map(t => t.name ?? t.type), ['web_search', 'web_fetch', 'bash', 'code_interpreter']);
    assert.equal(body.tools[0].type, 'function');
    assert.ok(!body.include.includes('no_inline_citations'));
  }
  const native = await fixture({ listing: { supportsBackendSearch: true } }).post({ tools });
  assert.deepEqual(native.body.tools.map(t => t.type), ['function', 'function', 'web_search', 'x_search', 'code_interpreter']);
});

test('1.0.116 dynamic compaction headers use model percentages and stop after compaction', async () => {
  for (const [percent, expected] of [[undefined, '170000'], [74, '148000']]) {
    const { post } = fixture({ listing: { contextWindow: 200000, compactionAtTokens: true,
      autoCompactThresholdPercent: percent, compactionsRemaining: 4 } });
    const { headers } = await post();
    assert.equal(headers['x-compaction-at'], expected);
    assert.equal(headers['x-compactions-remaining'], '4');
    const after = await post({ messages: [{ ...userMessage('summary'), source: { kind: 'compact-checkpoint' } }] });
    assert.equal(after.headers['x-compaction-at'], undefined);
    assert.equal(after.headers['x-compactions-remaining'], '4');
  }
});
