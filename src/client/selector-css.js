import { GROK_MARK } from './icons.js';

// DSH 0.4 adds a wrapper around the model slot. Anchor the shared surface
// to the active model button, even when the optional credit ring is absent.
const MODEL = '[data-slot="conversation.input.model"] button[aria-haspopup="menu"]';
const LABEL = '[data-provider-id="grok"]';
const CAPSULE = `[data-composer-card] div:has(> [data-slot="conversation.input.right"]):has(${MODEL} ${LABEL})`;
const PICKER = `${CAPSULE} ${MODEL}`;
// Only the stock glyph is a direct SVG (0.2/0.3) or a span with a direct
// SVG (0.4). A team slot has its own indicator and must keep it.
const STOCK = `${PICKER}:has(> svg:first-child, > span:first-child > svg)`;
const MARK = 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill-rule="evenodd" d="${GROK_MARK}"/></svg>`,
);

export const selectorCss = `
${CAPSULE} {
  --grk-ink: #16171a;
  --grk-caption: #4b5057;
  --grk-edge: rgb(15 17 21 / 9%);
  --grk-track: rgb(15 17 21 / 19%);
  --grk-mark: linear-gradient(45deg, #606267, #101114 48%, #54575d 49%, #101114);
  box-sizing: border-box;
  gap: 6px;
  height: 30px;
  padding-inline: 7px 10px;
  border-radius: 999px;
  corner-shape: round;
  background: linear-gradient(125deg, rgb(8 17 37 / 5%), rgb(8 17 37 / 9%));
  box-shadow: inset 0 0 0 1px var(--grk-edge);
}
:where(body[data-ds-dark-theme]) ${CAPSULE} {
  --grk-ink: #fafafa;
  --grk-caption: #d3d4d7;
  --grk-edge: rgb(255 255 255 / 13%);
  --grk-track: rgb(255 255 255 / 30%);
  --grk-mark: linear-gradient(45deg, #c2c0bc, #fff 48%, #c0bebb 49%, #fff);
  background: linear-gradient(125deg, rgb(34 33 30 / 63%), rgb(12 11 10 / 70%) 58%, rgb(23 22 21 / 67%))
    rgb(255 255 255 / 8%);
  box-shadow: inset 0 0 0 1px var(--grk-edge), inset 0 1.4px 0 rgb(255 255 255 / 11%);
}
${CAPSULE}:has(button[aria-expanded="true"]) {
  --grk-edge: color-mix(in srgb, var(--grk-ink) 40%, transparent);
}
${CAPSULE} .grk-widget-trigger,
${PICKER} {
  height: 30px;
  padding: 0;
  border-radius: 999px;
  color: var(--grk-ink);
  background: transparent;
}
${CAPSULE} .grk-widget-trigger {
  min-width: 36px;
}
${CAPSULE} .grk-widget-trigger:focus-visible,
${PICKER}:focus-visible:not([data-selection-focus]) {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
  box-shadow: none;
}
${CAPSULE} .grk-widget-ring-text {
  fill: currentColor;
  font-size: 9.5px;
}
${CAPSULE} .grk-widget-ring-track {
  stroke: var(--grk-track);
  stroke-width: 1.5;
}
${CAPSULE} .grk-widget-ring-arc {
  stroke-width: 1.5;
}
${CAPSULE} .grk-widget-ring:not(.is-warning, .is-critical) .grk-widget-ring-arc {
  stroke: currentColor;
}
${PICKER} {
  font-weight: 500;
}
${PICKER}:disabled {
  color: var(--grk-caption);
}
${PICKER} > span:has(> ${LABEL}) ~ span:not(:has(*)):not([aria-hidden]) {
  font-size: 12px;
  font-weight: 500;
  color: var(--grk-caption);
}
${PICKER} > svg:last-child {
  color: var(--grk-caption);
}
/* Use DSH's own width measurement. Keep focus, menu and spinner on the real button. */
${STOCK} > :first-child {
  display: none;
}
${STOCK}::before {
  content: "";
  display: var(--dsh-composer-model-icon-display, none);
  flex: none;
  width: 18px;
  height: 18px;
  background: var(--grk-mark);
  mask: url("${MARK}") center / contain no-repeat;
}
@media (hover: hover) {
  ${CAPSULE}:hover {
    --grk-edge: color-mix(in srgb, var(--grk-ink) 24%, transparent);
    --grk-caption: var(--grk-ink);
  }
}
@media (max-width: 560px), (pointer: coarse) {
  /* Keep the pill aligned with send, with two independent touch targets. */
  ${CAPSULE} {
    height: 32px;
    margin-block: 6px;
    padding-inline: 4px;
    gap: 0;
  }
  ${CAPSULE}:has(.grk-widget-trigger) {
    padding-inline-start: 0;
  }
  ${CAPSULE} .grk-widget-trigger,
  ${PICKER} {
    min-height: 44px;
    min-width: 44px;
    justify-content: center;
  }
  ${PICKER} {
    padding-inline: 4px;
  }
}
`;
