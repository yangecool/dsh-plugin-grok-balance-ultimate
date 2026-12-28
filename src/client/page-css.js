/** Panel-scoped palette. The composer and other plugins keep the host theme. */
export const pageCss = `
.grk-page {
  --ink:#17181b;--muted:#696d75;--sheet:#fff;--canvas:#f6f7f9;--edge:#e4e6ea;--soft:#f1f2f5;
  --brand:#101113;--active:#0f9989;--bar:#c7cbd2;--dsw-alias-brand-primary:var(--brand);
  --dsw-alias-button-primary-fill:var(--brand);--dsw-alias-button-primary-hover:var(--muted);
  --dsw-alias-label-primary-foreground:var(--sheet);
  container:grk / inline-size;display:block;height:100%;min-height:0;overflow:auto;
  background:var(--canvas);color:var(--ink);font:14px/1.5 Inter,"Segoe UI","Noto Sans SC","Microsoft YaHei",sans-serif;
  font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased
}
body[data-ds-dark-theme] .grk-page {
  --ink:#f3f4f5;--muted:#afb3bb;--sheet:#202124;--canvas:#17181a;--edge:#33363b;--soft:#2a2c30;
  --brand:#fafafa;--bar:#595e67;--active:#4bc6ae
}
.grk-page *{box-sizing:border-box}
.grk-page :is(h1,h2,dl,dd,p){margin:0}
.grk-page [hidden]{display:none}
.grk-page :is(.grk-page-header,.grk-trend) button{cursor:pointer;font:inherit;color:inherit;border:0;background:none;padding:0}
.grk-page :is(button,summary):focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.grk-page-wrap{width:min(1072px,calc(100% - 96px));margin-inline:auto}
.grk-page-header{background:var(--sheet);border-bottom:1px solid var(--edge)}
.grk-page-mast{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;min-height:82px;gap:20px}
.grk-page-title{display:flex;align-items:center;gap:10px;font-size:21px;font-weight:650;letter-spacing:-.5px;white-space:nowrap}
.grk-page-title svg{width:33px;height:33px}
.grk-page-tabs,.grk-range{display:flex;gap:2px;padding:4px;border-radius:999px;background:var(--soft);border:1px solid var(--edge)}
.grk-page .grk-page-tabs button,.grk-page .grk-range button{display:flex;justify-content:center;align-items:center;gap:8px;color:var(--muted);padding:0 22px;height:33px;border-radius:inherit;white-space:nowrap;font-weight:500}
.grk-page :is(.grk-page-tabs,.grk-range) button[aria-pressed=true]{color:var(--brand);background:var(--sheet);box-shadow:0 1px 4px #0001;font-weight:600}
.grk-page-actions,.grk-page-status,.grk-page .grk-page-actions button{display:flex;align-items:center;white-space:nowrap;gap:7px}
.grk-page-actions{justify-content:flex-end;gap:18px;font-size:13px;color:var(--muted)}
.grk-page-actions button:disabled{opacity:.55;cursor:wait}
.grk-page :is(.grk-page-header,.grk-range) button:hover{color:var(--brand)}
.grk-page-status{border-right:1px solid var(--edge);padding-right:18px;color:var(--ink);line-height:16px}
.grk-page-status:before{content:"";height:7px;width:7px;background:var(--muted);border-radius:50%}
.grk-page-status.is-on:before{background:var(--active);box-shadow:0 0 0 3px color-mix(in srgb,var(--active) 11%,transparent)}
.grk-page-column{padding:32px 0 42px;--inset:30px}
.grk-page-meta{color:var(--muted);font-size:12px;text-align:center}
.grk-page-stale{margin-right:12px;color:var(--dsw-alias-warning,#ba7716)}
.grk-panel,.grk-page .grk-card{background:var(--sheet);border:1px solid var(--edge);box-shadow:0 3px 12px #10182803;border-radius:14px;min-width:0}
.grk-page .grk-card{padding:24px var(--inset)}
.grk-trend>.grk-empty{padding:40px 0}
.grk-page .grk-card-title,.grk-trend h2{font-size:17px;font-weight:600;line-height:1.45}
.grk-plan{overflow:hidden}
.grk-balances{display:grid;grid-template-columns:1fr 1fr}
.grk-budget{padding:22px var(--inset) 18px;font-size:13px;color:var(--muted);display:grid;align-content:start;gap:5px;overflow-wrap:anywhere}
.grk-budget strong{color:var(--ink);font-size:clamp(26px,3.1cqi,34px);font-weight:500;letter-spacing:-.8px;line-height:1.2}
.grk-caption{margin-top:5px;display:flex;gap:6px;align-items:center;min-height:28px;white-space:pre-wrap}
.grk-credits{position:relative;isolation:isolate;color:#dddfe3;background:linear-gradient(113deg,#08090b,#1e2024 92%)}
.grk-credits strong{color:white}
.grk-credits>svg{position:absolute;right:0;top:0;height:100%;width:65%;z-index:-1;fill:none;stroke:#fff;stroke-width:.9;opacity:.32;mask-image:linear-gradient(95deg,transparent,#000)}
.grk-pace{border-top:1px solid var(--edge);padding:18px var(--inset);display:grid;grid-template-columns:auto 1fr 1fr;align-items:center;gap:clamp(25px,5cqi,64px);font-size:13px;color:var(--muted)}
.grk-tier strong{display:flex;align-items:center;gap:9px;font-size:15px;font-weight:550;color:var(--ink);margin-bottom:3px;overflow-wrap:anywhere}
.grk-tier span{padding:0 8px;font-size:12px;line-height:20px;border-radius:6px;background:var(--soft);white-space:nowrap}
.grk-pace-row>div:first-child,.grk-trend-head,.grk-details summary{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.grk-pace-row b{font-weight:500;color:var(--ink)}
.grk-track{margin-top:8px;background:var(--soft);height:7px;border-radius:8px}
.grk-track>div{background:var(--brand);height:100%;border-radius:8px}
.grk-pace-row:last-child .grk-track>div{background:var(--active)}
.grk-trend{padding:23px var(--inset) 0}
.grk-trend h2{display:flex;align-items:center;gap:9px}
.grk-trend h2 span{font-size:13px;font-weight:400;color:var(--muted)}
.grk-range{padding:3px;border:0;border-radius:11px}
.grk-page .grk-range button{padding:0 15px;font-size:13px;height:30px;border-radius:8px}
.grk-metrics{display:grid;grid-template-columns:repeat(4,1fr);padding:26px 0 10px;color:var(--muted);font-size:13px;gap:12px}
.grk-metrics dd{margin-top:4px;font-size:clamp(20px,2.45cqi,27px);font-weight:500;line-height:1.35;color:var(--ink);letter-spacing:-.5px;overflow-wrap:anywhere}
.grk-metrics>div:is(:nth-child(2),:last-child) dt:before{content:"";display:inline-block;width:8px;height:8px;border-radius:2px;background:var(--brand);margin-right:7px}
.grk-metrics>div:last-child dt:before{background:var(--active)}
.grk-bars button span{display:block;overflow:hidden}
.grk-bars button span i{display:block;background:var(--active);opacity:.55}
.grk-bars button[aria-pressed=true] span i{opacity:1}
.grk-readout{font-size:13px;line-height:22px;margin-bottom:7px;white-space:pre-wrap;overflow-wrap:anywhere}
.grk-bill{padding-inline:var(--inset)}
.grk-chart{height:172px;position:relative;margin:28px 0 44px 58px;color:var(--muted);font-size:12px}
.grk-grid{position:absolute;width:100%;border-top:1px dashed var(--edge);pointer-events:none}
.grk-grid span{white-space:nowrap;position:absolute;right:calc(100% + 10px);transform:translateY(-50%)}
.grk-bars{display:flex;position:relative;height:100%;align-items:stretch}
.grk-page .grk-bars button{position:relative;display:flex;align-items:flex-end;justify-content:center;flex:1;min-width:0}
.grk-bars button span{width:55%;max-width:57px;background:var(--bar);border-radius:6px 6px 0 0;min-height:2px}
.grk-bars button[aria-pressed=true] span{background:var(--brand)}
.grk-bars small{position:absolute;top:calc(100% + 10px);font-size:12px;white-space:nowrap}
.grk-bars button[aria-pressed=true] small{color:var(--ink);font-weight:600}
.grk-note{padding:0 0 18px;font-size:12px;color:var(--muted)}
.grk-details{border-top:1px solid var(--edge)}
.grk-details summary{padding:15px 0;cursor:pointer;font-size:13px;font-weight:500}
.grk-details[open] summary svg{transform:rotate(180deg)}
.grk-details[open]{padding-bottom:14px}
.grk-catalog{container:grk-catalog / inline-size;--line:var(--edge,var(--dsw-alias-border-l1));--fg:var(--ink,var(--dsw-alias-label-primary));--hint:var(--muted,var(--dsw-alias-label-secondary))}
.grk-catalog.is-compact{margin-top:10px;padding:10px 0;border:0;border-top:1px solid var(--line);border-radius:0;background:none}
.grk-catalog .grk-card-head{align-items:center;flex-wrap:wrap}
.grk-catalog .grk-card-headings{flex:1 1 160px}
.grk-catalog .grk-card-title button{display:flex;align-items:center;gap:6px;background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:0}
.grk-catalog .grk-card-title button[aria-expanded=true] svg{transform:rotate(180deg)}
.grk-catalog .grk-card-actions{max-width:100%}
.grk-catalog .grk-catalog-refresh{min-width:108px;justify-content:center}
.grk-catalog ul{list-style:none;padding:0;margin:0;max-height:540px;overflow:auto;scrollbar-width:thin}
.grk-catalog li{display:flex;align-items:center;justify-content:space-between;gap:6px 20px;padding:12px 0;border-top:1px solid var(--line);color:var(--fg);font-size:13px;line-height:1.55}
.grk-catalog li:last-child{padding-bottom:0}
.grk-catalog-id{display:flex;align-items:center;flex-wrap:wrap;column-gap:8px;min-width:0;overflow-wrap:anywhere}
.grk-catalog-id strong{font-size:14px;font-weight:600}
.grk-catalog-new{border-radius:6px;font-weight:600;padding:1px 6px;font-size:11px;color:var(--sheet,var(--dsw-alias-bg-layer-1));background:var(--fg)}
.grk-catalog small{display:flex;gap:10px;flex-wrap:wrap;width:100%;font-size:12px;color:var(--hint)}
.grk-catalog-facts{text-align:right;flex:none}
.grk-catalog-facts small{justify-content:flex-end}
.grk-catalog-facts .is-default{font-weight:600;color:var(--fg)}
.grk-catalog-skeleton{height:236px;background:repeating-linear-gradient(0deg,transparent 0 58px,var(--line) 58px 59px)}
@container grk-catalog (max-width:515px){
  .grk-catalog li{flex-direction:column;align-items:stretch}
  .grk-catalog-facts{text-align:left;font-size:12px;overflow-wrap:anywhere}
  .grk-catalog-facts small{justify-content:flex-start}
}
/* Settings and usage share the same layout variables. */
/* Card hosts: named classes only carry layout constraints, not chrome. */
.grk-page-card {
  min-width: 0;
}

/* Sidebar glyph root. */
.grk-page-icon {
  display: block;
  flex: none;
  overflow: visible;
}

/* Section scaffolding */
.grk-page-sections {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}
.grk-page-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
  margin: 4px 0 -6px;
}
.grk-page-section-title {
  margin: 0;
  font-size: 14px;
  line-height: 22px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.grk-page-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.grk-page-inline {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.grk-page-spacer {
  flex: 1;
}

/* Sign-in card */
.grk-page-auth {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 14px;
  min-width: 0;
}
.grk-page-auth-title {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.grk-page-auth-body {
  margin: 0;
  max-width: 58ch;
  font-size: 13px;
  line-height: 21px;
  color: var(--dsw-alias-label-secondary);
}
.grk-page-auth-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.grk-page-waiting {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: var(--dsw-alias-label-secondary);
}

/* Device confirmation code */
.grk-page-device-code {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 14px 16px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent);
  box-sizing: border-box;
}
.grk-page-device-code-value {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  font-family: var(--dsw-font-family-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 28px;
  line-height: 36px;
  font-weight: 600;
  letter-spacing: 0.18em;
  color: var(--dsw-alias-label-primary);
  text-align: left;
  cursor: copy;
  overflow-wrap: anywhere;
}
.grk-page-device-code-value:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
  border-radius: 6px;
}

/* Billing period progress */
.grk-page-period {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.grk-page-period-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
}
.grk-page-period-label {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.grk-page-period-countdown {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}

/* Usage history table */
.grk-page-history {
  min-width: 0;
  max-height: 320px;
  overflow: auto;
}
.grk-page-history-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
  line-height: 20px;
}
.grk-page-history-table th {
  position: sticky;
  top: 0;
  padding: 6px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  text-align: right;
  white-space: nowrap;
}
.grk-page-history-table th:first-child {
  text-align: left;
}
.grk-page-history-table td {
  padding: 7px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary);
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.grk-page-history-table td:first-child {
  text-align: left;
  color: var(--dsw-alias-label-primary);
}
.grk-page-history-table tr:last-child td {
  border-bottom: none;
}
.grk-page-history-total {
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

/* Inline confirm row */
.grk-page-confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent);
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  box-sizing: border-box;
}
.grk-page-confirm-text {
  flex: 1 1 220px;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
}

/* Settings form */
.grk-page-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 0;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  min-width: 0;
}
.grk-page-field:first-of-type {
  padding-top: 0;
}
.grk-page-field:last-of-type {
  border-bottom: none;
  padding-bottom: 0;
}
.grk-page-field-label {
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.grk-page-field-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.grk-page-field-hint {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.grk-page-field-error {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
}
.grk-page-input {
  height: 32px;
  width: 240px;
  max-width: 100%;
  min-width: 0;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  outline: none;
  box-sizing: border-box;
}
.grk-page-input.is-narrow {
  width: 110px;
}
.grk-page-input:hover {
  border-color: var(--dsw-alias-border-l2);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 3%, transparent);
}
.grk-page-input:focus-visible {
  border-color: var(--dsw-alias-brand-primary);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent);
}
.grk-page-form-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding-top: 14px;
}
.grk-page-save-feedback {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.grk-page-save-feedback.is-success {
  color: var(--dsw-alias-state-success-primary);
}
.grk-page-save-feedback.is-error {
  color: var(--dsw-alias-state-error-primary);
}

/* Switch */
.grk-page-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  user-select: none;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
}
.grk-page-switch input {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
.grk-page-switch-track {
  position: relative;
  flex: none;
  width: 34px;
  height: 20px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 16%, transparent);
  transition: background 140ms ease;
}
.grk-page-switch-thumb {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--dsw-alias-label-primary) 24%, transparent);
  transition: transform 140ms ease;
}
.grk-page-switch input:checked + .grk-page-switch-track {
  background: var(--dsw-alias-brand-primary);
}
.grk-page-switch input:checked + .grk-page-switch-track .grk-page-switch-thumb {
  transform: translateX(14px);
}
.grk-page-switch input:focus-visible + .grk-page-switch-track {
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, transparent);
}

/* Loading skeletons */
.grk-page-skeleton {
  background: var(--dsw-alias-bg-skeleton);
  border-radius: 8px;
  animation: grk-page-pulse 1.6s ease-in-out infinite;
}
.grk-page-skeleton-line {
  height: 12px;
  width: 100%;
}
.grk-page-skeleton-line.is-short {
  width: 46%;
}
@keyframes grk-page-pulse {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}

/* Narrow layouts */
@container grk (max-width: 980px) {
  .grk-page-wrap{width:calc(100% - 56px)}
  .grk-page .grk-page-actions button span{display:none}
  .grk-page .grk-page-actions button{height:32px;width:24px;justify-content:center}
  .grk-page-actions{gap:10px}
  .grk-bars:has(button:nth-child(8)) button:nth-child(even):not(:last-child) small{visibility:hidden}
}
@container grk (max-width: 740px) {
  .grk-page-wrap{width:calc(100% - 32px)}
  .grk-page-mast{grid-template-columns:1fr auto;gap:12px;padding:16px 0}
  .grk-page-title{font-size:18px}
  .grk-page-title svg{width:27px;height:27px}
  .grk-page-tabs{grid-area:2/1/3/3}
  .grk-page-tabs button{flex:1}
  .grk-page-column{--inset:18px;padding-top:20px}
  .grk-pace{grid-template-columns:1fr 1fr;gap:18px}
  .grk-tier{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .grk-chart{height:154px}
  .grk-bars:has(button:nth-child(8)) button small{visibility:hidden}
  .grk-bars:has(button:nth-child(8)) button:is(:first-child,:last-child) small{visibility:visible}
  .grk-bars button small{font-size:11px}
  .grk-bars button:first-child small{left:0}
  .grk-bars button:last-child small{right:0}
}
@container grk (max-width: 540px) {
  .grk-page-input,.grk-range{width:100%}
  .grk-page .grk-range button{flex:1;padding:0 6px}
  .grk-metrics{grid-template-columns:1fr 1fr}
  .grk-balances{grid-template-columns:1fr}
  .grk-budget{padding-block:16px;gap:2px}
  .grk-caption{margin-top:0}
  .grk-trend-head{gap:16px}
  .grk-bars button:nth-child(even):not(:last-child) small{visibility:hidden}
  .grk-bars button:nth-last-child(2) small{visibility:hidden}
  .grk-page .grk-page-field{flex-wrap:wrap}
}
@container grk (max-width: 370px) {
  .grk-bars button:nth-child(3) small,.grk-bars button:nth-child(5) small{visibility:hidden}
  .grk-page-status{display:none}
  .grk-pace{grid-template-columns:1fr}
}
@media (prefers-reduced-motion: reduce) {
  .grk-page-skeleton {
    animation: none;
  }
  .grk-page-switch-track,
  .grk-page-switch-thumb {
    transition: none;
  }
}
`;
