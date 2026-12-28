/** Grok model discovery shared by the plugin page and the DSH provider card. */
import { rt } from './runtime.js';
import { fetchModels } from './state.js';
import { Button, Card, Icon } from './ui.js';

const el = (...args) => rt.h(...args);

function saveKnown(key, ids) {
  try {
    if (key) localStorage.setItem(key, JSON.stringify(ids));
  } catch { /* Still compare changes in the current view. */ }
}

function readKnown(key, ids) {
  try {
    const stored = key && JSON.parse(localStorage.getItem(key));
    if (Array.isArray(stored)) return stored;
  } catch { /* Missing or unavailable local storage. */ }
  saveKnown(key, ids);
  return ids;
}

function tokenCount(n) {
  if (n % 1_000_000 === 0) return n / 1_000_000 + 'M';
  if (n % 1000 === 0) return n / 1000 + 'K';
  return n.toLocaleString();
}

function modelRow(t, model, fresh) {
  const name = model.name || model.id;
  const facts = [
    model.contextWindow && t('catalog.context', { n: tokenCount(model.contextWindow) }),
    model.maxTokens && t('catalog.output', { n: tokenCount(model.maxTokens) }),
    model.input?.includes('image') && t('catalog.vision'),
  ].filter(Boolean);
  return el('li', { key: model.id },
    el('div', { className: 'grk-catalog-id' },
      el('strong', null, name),
      fresh && el('span', { className: 'grk-catalog-new' }, t('catalog.new')),
      name !== model.id && el('small', null, model.id)),
    el('div', { className: 'grk-catalog-facts' },
      el('span', null, facts.join(' · ')),
      model.reasoningEfforts?.length > 0 && el('small', null, model.reasoningEfforts.map(level =>
        el('span', { key: level, className: level === model.defaultEffort ? 'is-default' : '' }, level)))));
}

export function ModelCatalog({ t, active, account, compact = false }) {
  const { useEffect, useRef, useState } = rt.React;
  const [listing, setListing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [known, setKnown] = useState(null);
  const [expanded, setExpanded] = useState(!compact);
  const request = useRef(0);
  const storageKey = account ? 'grok-balance:models:' + account : null;

  async function load(force) {
    const id = ++request.current;
    setBusy(true);
    setFailed(false);
    try {
      const next = await fetchModels(force);
      if (id !== request.current) return;
      if (next.status === 'live') {
        const ids = next.models.map(model => model.id);
        const previous = known ?? readKnown(storageKey, ids);
        setKnown(previous);
        if (compact && (force || ids.some(value => !previous.includes(value)))) setExpanded(true);
      }
      setListing(next);
    } catch {
      if (id === request.current) setFailed(true);
    } finally {
      if (id === request.current) setBusy(false);
    }
  }

  useEffect(() => {
    if (active) void load(false);
    return () => { request.current += 1; };
  }, [active]);

  const status = failed ? 'failed' : listing?.status;
  const models = listing?.models ?? [];
  const seen = new Set(known);
  const fresh = model => Boolean(known && (listing?.status === 'live' || listing?.status === 'stale') && !seen.has(model.id));
  const added = models.filter(fresh).length;
  const rows = [...models].sort((a, b) => Number(fresh(b)) - Number(fresh(a)));
  const time = listing?.updatedAt && new Date(listing.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const subtitle = status === 'live'
    ? t('catalog.synced', { n: models.length, time }) + (added ? t('catalog.added', { n: added }) : '')
    : t('catalog.' + (status || 'loading'));
  const markRead = () => {
    const ids = models.map(model => model.id);
    saveKnown(storageKey, ids);
    setKnown(ids);
  };
  const actions = el(rt.React.Fragment, null,
    added > 0 && el(Button, { size: 'sm', variant: 'subtle', disabled: busy, onClick: markRead }, t('catalog.read')),
    status !== 'configured' && el(Button, {
      size: 'sm', busy, onClick: () => void load(true), className: 'grk-catalog-refresh',
    }, !busy && el(Icon, { name: 'refresh', size: 14 }), t(busy ? 'catalog.busy' : 'catalog.refresh')));
  const title = compact && models.length
    ? el('button', { type: 'button', 'aria-expanded': expanded, onClick: () => setExpanded(!expanded) },
      t('catalog.title'), el(Icon, { name: 'chevronDown', size: 14 }))
    : t('catalog.title');
  return el(Card, {
    className: 'grk-catalog' + (compact ? ' is-compact' : ''),
    title, actions,
    subtitle: el('span', { role: 'status', 'aria-live': 'polite' }, subtitle),
  }, expanded && models.length > 0
    ? el('ul', null, rows.map(model => modelRow(t, model, fresh(model))))
    : !compact && !listing && busy
      ? el('div', { className: 'grk-catalog-skeleton', 'aria-hidden': true }) : null);
}
