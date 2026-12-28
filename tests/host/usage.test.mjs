import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createUsageTracker } from '../../lib/host/usage.js';
import { createGrokAdapter, resolveProfiles } from '../../lib/host/llm/index.js';
import { collectStream, completedText, sseResponse, userMessage } from './llm/helpers.mjs';

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'grok-usage-'));
  const login = { userId: 'userA', accessToken: 'access' };
  const store = { configPath: () => join(home, 'config.json'), readLogin: () => login };
  let time = new Date(2026, 10, 1, 23, 59);
  const open = () => createUsageTracker({ store, now: () => time.getTime() });
  const tracker = open();
  t.after(() => { tracker.close(); rmSync(home, { recursive: true, force: true }); });
  return { tracker, login, home, open, advance(day) { time = new Date(2026, 10, day, 0, 1); } };
}

test('subscription usage survives reloads and stays separate from API keys and reasoning', async t => {
  const { tracker, home, open } = fixture(t);
  assert.equal(tracker.read().length, 14);
  assert.deepEqual(readdirSync(home), []);
  for (const profile of [{ authMode: 'grok-subscription' }, { authMode: 'api-key' }]) {
    const adapter = createGrokAdapter({
      profiles: () => resolveProfiles({ grok: profile }),
      resolveAgentId: () => 'agent', resolveApiKey: async () => 'access', usage: tracker,
      requestFetch: async () => {
        const events = completedText('fixture');
        events[0].response.usage = {
          input_tokens: 100, output_tokens: 12,
          input_tokens_details: { cached_tokens: 65, cache_write_tokens: 7 },
          output_tokens_details: { reasoning_tokens: 8 },
        };
        return sseResponse(events);
      },
    });
    const chunks = await collectStream(adapter, {
      provider: 'grok', model: 'grok-4.6', messages: [userMessage('fixture')], sessionId: 'test',
    });
    assert.equal(chunks.at(-1).type, 'finish');
  }
  tracker.close();
  const next = open();
  try {
    assert.deepEqual(next.read().at(-1), { day: '2026-11-01', requests: 1, input: 100, cached: 65, output: 12 });
    if (process.platform !== 'win32') assert.equal(statSync(join(home, 'grok-usage.sqlite')).mode & 0o777, 0o600);
  } finally { next.close(); }
});

test('daily counters match the account at dispatch, keep gaps and expire after 14 calendar days', t => {
  const { tracker, login, advance } = fixture(t);
  assert.equal(tracker.bindRequest('wrong'), undefined);
  const record = tracker.bindRequest('access');
  login.userId = 'userB';
  record({ inputTokens: 5, outputTokens: 2, cacheReadTokens: 0 });
  assert.deepEqual(tracker.read().at(-1), { day: '2026-11-01' });
  login.userId = 'userA';
  assert.equal(tracker.read().at(-1).cached, 0);
  record({ inputTokens: 9, outputTokens: 10 });
  record({ inputTokens: 0, outputTokens: 0 });
  assert.deepEqual(tracker.read().at(-1), { day: '2026-11-01', requests: 2, input: 14, output: 12, cached: null });
  advance(2);
  assert.equal(tracker.read().at(-2).requests, 2);
  assert.equal(tracker.read().at(-1).input, undefined);
  advance(15);
  record({ inputTokens: 4, outputTokens: 1 });
  assert.equal(tracker.read().filter(day => day.requests).length, 1);
  login.userId = null;
  assert.equal(tracker.bindRequest('access'), undefined);
  assert.equal(tracker.read(), null);
});

test('statistics failures cannot interrupt a response', () => {
  const store = { configPath: () => '/mock/config.json', readLogin() { throw new Error('unavailable'); } };
  const tracker = createUsageTracker({ store });
  assert.equal(tracker.bindRequest('access'), undefined);
  assert.equal(tracker.read(), null);
  tracker.close();
});

test('search-only and follow-up usage count separately without duplicating DSH usage events', async t => {
  const { tracker } = fixture(t);
  const first = [{
    type: 'response.completed',
    response: {
      id: 'resp_search',
      output: [{ type: 'web_search_call', id: 'ws_1', status: 'completed', action: { type: 'search', query: 'fixture' } }],
      usage: { input_tokens: 45, output_tokens: 4 },
    },
  }, '[DONE]'];
  const second = completedText('done');
  second[0].response.usage = { input_tokens: 78, output_tokens: 9 };
  const replies = [first, second];
  const adapter = createGrokAdapter({
    profiles: () => resolveProfiles({ grok: { authMode: 'grok-subscription' } }),
    resolveAgentId: () => 'agent', resolveApiKey: async () => 'access', usage: tracker,
    requestFetch: async () => sseResponse(replies.shift()),
  });
  const chunks = await collectStream(adapter, {
    provider: 'grok', model: 'grok-4.6', messages: [userMessage('fixture')], sessionId: 'test',
  });
  assert.equal(chunks.filter(chunk => chunk.type === 'usage').length, 1);
  assert.equal(chunks.at(-1).reason.kind, 'stop');
  const row = tracker.read().at(-1);
  assert.equal(row.requests, 2);
  assert.equal(row.input, 123);
  assert.equal(row.output, 13);
});
