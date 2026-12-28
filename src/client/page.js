/** Root-scoped sidebar panel shared by all conversations. */
import { rt } from './runtime.js';
import { state } from './state.js';
import { useLocalized, useNow, useSnapshot } from './hooks.js';
import { Icon, Notice, Button, Spinner } from './ui.js';
import { formatRelative } from './format.js';
import { ModelCatalog } from './model-catalog.js';
import { SettingsCard } from './page-settings.js';
import { AccountCard, LoginCard, BillingDetails } from './page-sections.js';
import { Dashboard } from './dashboard.js';
import { cls, errorTextOf, isNumber } from './page-helpers.js';
import { openExternal, SUPERGROK_URL } from './page-links.js';

export { pageCss } from './page-css.js';
export { pageDicts } from './page-dicts.js';

function el(...args) {
  return rt.h(...args);
}

function PageHeader({ t, loggedIn, busy, onRefresh, tab, onTab }) {
  return el('header', { className: 'grk-page-header' },
    el('div', { className: 'grk-page-wrap grk-page-mast' },
      el('h1', { className: 'grk-page-title' }, el(PanelIcon, { size: 24, active: true }), 'Grok Build'),
      el('div', { className: 'grk-page-tabs' },
        ['usage', 'settings'].map(id => el('button', {
          key: id, type: 'button', 'aria-pressed': tab === id, onClick: () => onTab(id),
        }, el(Icon, { name: id === 'usage' ? 'gauge' : 'settings', size: 17 }), t('page.' + id)))),
      el('div', { className: 'grk-page-actions' },
        el('span', { className: cls('grk-page-status', loggedIn && 'is-on') },
          t(loggedIn ? 'page.connected' : 'page.signedOut')),
        el('button', {
          type: 'button', onClick: onRefresh, disabled: busy, 'aria-label': t('page.refreshAria'),
        }, busy ? el(Spinner, { size: 15 }) : el(Icon, { name: 'refresh', size: 15 }),
        el('span', null, t('page.refresh'))),
        loggedIn && el('button', {
          type: 'button', onClick: () => openExternal(SUPERGROK_URL), 'aria-label': t('page.openConsole'),
        }, el(Icon, { name: 'external', size: 15 }), el('span', null, t('page.openConsole'))))));
}

export function GrokUsagePage(props) {
  const snap = useSnapshot();
  const { locale, t: translate } = useLocalized();
  const t = typeof props?.t === 'function' ? props.t : translate;
  const now = useNow(30_000);
  const [tab, setTab] = rt.React.useState('usage');
  const { config, login, loggedIn, overview, flow, loading, lastUpdated } = snap;
  const { user, billing, topup, localUsage } = overview ?? {};
  const busy = loading.overview === true;
  const error = overview?.error ?? billing?.error ?? (!billing && snap.error);
  const refresh = () => { void state.refreshOverview({ force: true }); };

  rt.React.useEffect(() => {
    if (loggedIn) void state.refreshOverview();
    else setTab('usage');
  }, [loggedIn]);

  // Keep unsaved settings and the selected metric when switching tabs.
  return el('div', { className: 'grk-page' },
    el(PageHeader, { t, loggedIn, busy, onRefresh: refresh, tab, onTab: setTab }),
    el('div', { className: 'grk-page-wrap grk-page-column' },
      el('div', { className: 'grk-page-sections', hidden: tab !== 'usage' },
        !loggedIn && el(LoginCard, { t, flow, loginExpired: snap.loginExpired, loadingLogin: loading.login }),
        loggedIn && error && el(Notice, {
          tone: 'error', title: t('page.errorTitle'),
          action: el(Button, { size: 'sm', onClick: refresh, disabled: busy }, t('page.retry')),
        }, errorTextOf(error, t)),
        loggedIn && !error && !billing && el('div', { className: 'grk-page-meta', role: 'status' },
          busy ? t('page.loading') : t('page.usageUnavailable')),
        loggedIn && (billing || localUsage) && el(Dashboard, {
          t, locale, now, billing: billing?.error ? null : billing, user, localUsage,
        }),
        loggedIn && isNumber(lastUpdated) && el('div', { className: 'grk-page-meta', role: 'status' },
          overview?.stale && el('span', { className: 'grk-page-stale' }, t('page.stale')),
          t('page.lastUpdated', { time: formatRelative(lastUpdated, t, now) }))),
      el('div', { className: 'grk-page-sections', hidden: tab !== 'settings' },
        loggedIn && el(AccountCard, { t, locale, now, login, user, billing }),
        loggedIn && el(ModelCatalog, {
          t, active: tab === 'settings', key: login?.userId || 'session', account: login?.userId,
        }),
        loggedIn && el(BillingDetails, { t, locale, billing, topup }),
        el(SettingsCard, { t, config }))));
}

/**
 * Sidebar glyph of the usage page: the Grok mark (the two-stroke xAI glyph),
 * like the plain mark the Qwen usage entry draws. 16/18px target size,
 * `currentColor` fill, no external assets.
 * @param props - `size` in pixels (clamped 12..24), `active` selection flag.
 * @returns the sidebar icon element.
 */
export function PanelIcon(props) {
  const { size = 16, active = false } = props ?? {};
  const numeric = Number(size);
  const pixels = Number.isFinite(numeric) ? Math.max(12, Math.min(24, numeric)) : 16;
  const selected = active === true;
  return el('svg', {
    className: cls('grk-page-icon', selected ? 'is-active' : null),
    width: pixels,
    height: pixels,
    viewBox: '0 0 24 24',
    fill: 'none',
    xmlns: 'http://www.w3.org/2000/svg',
    'aria-hidden': 'true',
    focusable: 'false',
  },
  el('g', {
    fill: 'currentColor',
    fillRule: 'evenodd',
    opacity: selected ? 1 : 0.82,
  },
  el('path', { d: 'M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292' }),
  el('path', { d: 'M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815' })));
}
