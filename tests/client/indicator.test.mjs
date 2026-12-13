/**
 * Provider-gate behavior for the composer widget.
 *
 * The gate decides whether the Grok credit widget may mount in a conversation.
 * It must stay closed until the session's provider is resolved, so a session
 * that never uses Grok cannot flash the widget's loading state on mount.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { providerAllowed } from '../../src/client/indicator.js';

test('provider gate waits for the first directory snapshot', () => {
  assert.equal(providerAllowed({ ready: false, available: true, provider: 'grok' }), false);
  assert.equal(providerAllowed(null), false);
  assert.equal(providerAllowed({}), false);
});

test('provider gate hides an unresolved provider', () => {
  assert.equal(providerAllowed({ ready: true, available: true, provider: null }), false);
  assert.equal(providerAllowed({ ready: true, available: true, provider: '' }), false);
});

test('provider gate renders only for the grok provider', () => {
  assert.equal(providerAllowed({ ready: true, available: true, provider: 'grok' }), true);
  assert.equal(providerAllowed({ ready: true, available: true, provider: 'deepseek-account' }), false);
  assert.equal(providerAllowed({ ready: true, available: true, provider: 'qwenai-cloud-cn' }), false);
});

test('a missing directory service keeps the widget available', () => {
  assert.equal(providerAllowed({ ready: true, available: false, provider: null }), true);
});
