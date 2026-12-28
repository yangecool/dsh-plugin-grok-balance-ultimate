/** Account quota is independent from locally recorded subscription usage. */
import { rt } from './runtime.js';
import { Icon, EmptyState } from './ui.js';
import { formatPercent } from './format.js';
import { clampPercent, isNumber, remainingPercentOf, toMs } from './page-helpers.js';
import {
  formatCountdown, formatDateTime, formatNumber, formatCompact, periodElapsedPercent, periodTypeLabel, tierLabel,
} from './page-format.js';

function Plan({ t, locale, now, user, billing, localUsage }) {
  const h = rt.h;
  const period = billing.currentPeriod;
  const end = toMs(period?.end);
  const tier = tierLabel(user?.subscriptionTier ?? billing.subscriptionTier, t);
  const type = periodTypeLabel(period?.type, t);
  const date = value => formatDateTime(value, locale, { dateOnly: true });
  const pct = value => isNumber(value) ? formatPercent(value, locale, 1) : '—';
  const today = localUsage?.at(-1);
  const total = totalTokens(today);
  const hit = today?.input > 0 && isNumber(today.cached) ? pct(today.cached / today.input * 100) : null;
  function meter(label, value) {
    return h('div', { className: 'grk-pace-row' },
      h('div', null, t(label), h('b', null, pct(value))),
      h('div', { className: 'grk-track' }, isNumber(value) &&
        h('div', { style: { width: value + '%' } })));
  }
  return h('section', { className: 'grk-panel grk-plan', 'aria-label': t('page.summary') },
    h('div', { className: 'grk-balances' },
      h('div', { className: 'grk-budget grk-credits' },
        h('svg', { viewBox: '0 0 340 150', preserveAspectRatio: 'xMaxYMid slice', 'aria-hidden': true },
          Array.from({ length: 18 }, (_, i) => h('ellipse', {
            key: i, cx: 267 + i * 5, cy: 91, rx: 192, ry: 57 + i * 4,
            transform: 'rotate(' + (-42 + i * 1.25) + ' 270 90)',
          }))),
        h('div', null, t('page.remaining')),
        h('strong', null, pct(remainingPercentOf(billing))),
        h('div', { className: 'grk-caption', title: formatDateTime(end, locale) },
          h(Icon, { name: 'clock', size: 14 }),
          end === null ? t('page.usageResetsIn') + ' —' : end <= now ? t('time.resetDue')
            : t('page.periodEndsIn', { time: formatCountdown(end - now, t) }))),
      h('div', { className: 'grk-budget' },
        h('div', null, t('page.today')),
        h('strong', null, formatNumber(total, locale)),
        h('div', { className: 'grk-caption' }, total === null ? t('page.noToday') :
          [t('page.requests', { n: formatNumber(today.requests, locale) }),
            hit && t('page.hit', { n: hit })].filter(Boolean).join('  ·  ')))),
    h('div', { className: 'grk-pace' },
      h('div', { className: 'grk-tier' },
        h('strong', null, tier ?? 'Grok', type && h('span', null, type)),
        h('div', null, date(period?.start), ' – ', date(end),
          billing.isUnifiedBillingUser && '  ·  ' + t('page.usageUnifiedBilling'))),
      meter('page.usageUsed', clampPercent(billing.creditUsagePercent)),
      meter('page.elapsed', periodElapsedPercent(period, now))));
}

function totalTokens(row) {
  return isNumber(row?.input) && isNumber(row.output) ? row.input + row.output : null;
}

/** Missing days stay empty. Cache hits are part of input, never added twice. */
export function tokenView(rows, range) {
  const days = (Array.isArray(rows) ? rows : []).filter(row => typeof row?.day === 'string').slice(-range);
  const reported = days.filter(row => totalTokens(row) !== null);
  const sum = key => reported.length && reported.every(row => isNumber(row[key]))
    ? reported.reduce((n, row) => n + row[key], 0) : null;
  const totals = { input: sum('input'), output: sum('output'), cached: sum('cached') };
  const peak = Math.max(1, ...reported.map(totalTokens));
  const step = Math.max(1, 10 ** Math.floor(Math.log10(peak / 4)));
  const ceiling = Math.ceil(peak / (4 * step)) * 4 * step;
  return { days, totals, ceiling, hasData: reported.length > 0 };
}

function DailyTable({ t, locale, days }) {
  const h = rt.h;
  const columns = ['day', 'calls', 'input', 'cache', 'output', 'tokens'];
  return h('details', { className: 'grk-details' },
    h('summary', null, t('page.daily'), h(Icon, { name: 'chevronDown', size: 16 })),
    h('div', { className: 'grk-page-history grk-scroll' },
      h('table', { className: 'grk-page-history-table' },
        h('thead', null, h('tr', null, columns.map(key =>
          h('th', { key, scope: 'col' }, t('page.' + key))))),
        h('tbody', null, [...days].reverse().map(row =>
          h('tr', { key: row.day }, h('td', null, row.day),
            [row.requests, row.input, row.cached, row.output, totalTokens(row)].map((value, i) =>
              h('td', { key: columns[i + 1] }, formatNumber(value, locale)))))))));
}

function Trend({ localUsage, locale, t }) {
  const h = rt.h;
  const [range, setRange] = rt.React.useState(7);
  const [selected, select] = rt.React.useState(null);
  const [hover, preview] = rt.React.useState(null);
  const { days, totals, ceiling, hasData } = tokenView(localUsage, range);
  const active = days.find(row => row.day === (hover ?? selected)) ?? days.at(-1);
  const number = value => formatNumber(value, locale);
  function stat(key, value) {
    return h('div', null, h('dt', null, t('page.' + key)), h('dd', null, number(value)));
  }
  const label = row => row.day.slice(5).replace('-', '/');
  const readout = row => totalTokens(row) === null ? label(row) + '  ·  —' : [label(row), number(totalTokens(row)) + ' Token',
    t('page.input') + ' ' + number(row.input), t('page.output') + ' ' + number(row.output),
    t('page.requests', { n: number(row.requests) })].join('  ·  ');
  return h('section', { className: 'grk-panel grk-trend' },
    h('div', { className: 'grk-trend-head' },
      h('h2', null, h(Icon, { name: 'chart', size: 18 }), t('page.trend'), h('span', null, t('page.local'))),
      h('div', { className: 'grk-range' },
        [7, 14].map(n => h('button', {
          key: n, type: 'button', 'aria-pressed': range === n,
          onClick: () => { setRange(n); select(null); preview(null); },
        }, t('page.range', { n }))))),
    !hasData ? h(EmptyState, {
      icon: 'chartArea', title: t('page.empty'), body: t('page.emptyBody'),
    }) : h(rt.React.Fragment, null,
      h('dl', { className: 'grk-metrics' },
        stat('tokens', totalTokens(totals)), stat('input', totals.input),
        stat('cache', totals.cached), stat('output', totals.output)),
      h('div', { className: 'grk-chart' },
        [1, .75, .5, .25, 0].map(ratio => h('div', {
          key: ratio, className: 'grk-grid', style: { top: 100 * (1 - ratio) + '%' }, 'aria-hidden': true,
        }, h('span', null, formatCompact(ceiling * ratio, locale)))),
        h('div', { className: 'grk-bars', onPointerLeave: () => preview(null) },
          days.map(row => {
            const total = totalTokens(row);
            return h('button', {
              key: row.day, type: 'button', 'aria-label': readout(row), 'aria-pressed': active === row,
              onClick: () => select(row.day), onFocus: () => { preview(null); select(row.day); },
              onPointerEnter: () => preview(row.day),
            }, total === null ? h('em', null, '—') :
              h('span', { style: { height: total / ceiling * 100 + '%' } },
                h('i', { style: { height: (total ? row.output / total * 100 : 0) + '%' } })),
            h('small', null, label(row)));
          }))),
      h('div', { className: 'grk-readout' }, readout(active)),
      h('p', { className: 'grk-note' }, t('page.localNote')),
      h(DailyTable, { t, locale, days })));
}

export function Dashboard(props) {
  return rt.h(rt.React.Fragment, null,
    props.billing && rt.h(Plan, props), rt.h(Trend, props));
}
