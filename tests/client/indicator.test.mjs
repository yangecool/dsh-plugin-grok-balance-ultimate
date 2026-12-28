/**
 * Provider gate and compact model selector for the composer widget.
 *
 * The gate decides whether the Grok credit widget may mount in a conversation.
 * It must stay closed until the session's provider is resolved, so a session
 * that never uses Grok cannot flash the widget's loading state on mount.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { GROK_MARK } from '../../src/client/icons.js';
import { selectorCss } from '../../src/client/selector-css.js';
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

test('the compact Grok mark follows the selected provider and DSH compact state', () => {
  const rule = selectorCss.split('}').find(block => block.includes('data:image/svg+xml,'));
  assert.ok(rule);
  assert.ok(rule.includes('[data-provider-id="grok"]'));
  assert.ok(rule.includes('var(--dsh-composer-model-icon-display, none)'));
  assert.ok(rule.includes(encodeURIComponent(GROK_MARK)));
});
