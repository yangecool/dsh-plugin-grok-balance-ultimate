# Changelog

All notable changes to this plugin are documented here. Version numbers follow
[SemVer](https://semver.org/).

## [Unreleased]

### Changed

- Group the Grok model selector and credit ring in a single pill with separate
  touch targets. The compact selector uses the Grok mark. Reasoning effort and
  menu controls adapt to the light and dark themes.

## [0.2.1] - 2026-12-28

### Changed

- Follow Grok Build 1.0.116 subscription behavior for subagent conversation
  groups, model defaults, tool streaming, compaction hints and backend search.
- Observe model-list ETags and response limits without changing pinned models.
- Show the last measured context in the credit popover separately from usage.

### Fixed

- Preserve DSH search functions for models without backend search, PTC and
  minimal tool restrictions, and custom prompts. Correct the stock Chat persona.
- Normalize reasoning replay after tool calls. Use DSH recovery for oversized
  image requests and at most one pre-answer thinking-loop retry per turn.

## [0.2.0] - 2026-12-28

### Changed

- Support DSH 0.4.0-rc.1. Include the Web client in Git tags and rebuild on pack.
- Refresh the account model list from either Grok settings or the DSH provider
  card. Mark newly discovered models and notify open model pickers.
- Resolve model capabilities and effort variants consistently across discovery,
  model selection and inference. Keep explicit model tables authoritative.
- Align Grok Build headers with 1.0.116. Normalize structured billing cycles,
  zero cents, legacy usage and on-demand spend.
- Match the Qwen panel layout with a monochrome subscription dashboard,
  local 7/14-day Token trends and expandable billing details in Settings.

### Fixed

- Respect image offloading, restricted reasoning menus and disabled reasoning.
  Isolate timeline reports and preserve the tool prefix during compaction
  with tool calls disabled. Scope prompt caching to first-party sessions.
- Keep cached models and usage separate across account changes. Count each
  completed hosted continuation and distinguish exhausted plans from throttling.

- **Auto review**: review requests no longer declare hosted or session tools, and
  the answer is reduced to reasoning plus one JSON text block. A review can no
  longer run the pending command or fail because Grok emitted extra blocks.
- **Composer credit ring**: the popover is portaled to the document body. The
  docked composer contains fixed descendants, so the inline panel was clipped
  and its refresh action could not be used. The ring no longer shrinks away
  when the model name is long.

### Added

- **Encrypted reasoning replay**: a completed response records the provider's
  reasoning items and hosted calls on the Harness `finish.replayState` envelope
  and replays them, in provider order, on the next request.
- **Hosted search citations**: hosted `web_search` answers append deduplicated
  `url_citation` sources at the end of the reply; a source whose title repeats
  its URL renders the URL once.
- Give native Grok web search its own setting. Preserve the existing DSH search
  provider switch. X search and cloud code execution each require an opt-in.
- **Search-provider yielding**: the Grok web-search provider steps aside inside
  a live session on another model route, so a second signed-in subscription
  keeps its own search without a `WEB_PROVIDER_AMBIGUOUS` failure.

## [0.1.0] - 2026-11-15

First release: Grok subscription integration for the DeepSeek Harness Web GUI,
ported from the grok-harness `llm-grok`/`grok-auth` packages and verified
against the grok-build 1.0.45 protocol.

### Added

- **xAI OAuth device login**: `登录 Grok` starts the RFC 8628 flow at
  `auth.x.ai`, the Host polls the token endpoint until the browser approval
  lands, and the session is persisted into the grok-build-compatible
  `~/.grok/auth.json` (one `issuer::client_id` scope, other scopes preserved,
  mode 0600, refresh-token rotation inside the final minute of the TTL).
- **Usage page** (sidebar entry): subscription tier, credit-usage percent,
  current billing period with reset countdown, prepaid balance, per-cycle
  usage history, the auto top-up rule, and the account identity — served from
  the subscription proxy's `/billing?format=credits`, `/user?include=subscription`,
  and `/auto-topup-rule` with TTL caching, single-flight de-duplication, and
  stale-last-good fallback.
- **Composer credit ring**: a single theme-colored ring on Grok-model
  conversations showing the remaining credit, with a popover carrying the
  period countdown, prepaid balance, and links to the page and the SuperGrok
  console.
- **Grok LLM route**: the `grok` provider (`grok-4.7`, `grok-4.7-build-fast`,
  `grok-4.6`, `grok-4.5`, 500k context, Responses API) registered on the `ctx.llm` seam — subscription
  mode rides the shared session against `cli-chat-proxy.grok.com` with the
  full grok-shell identity header set; API-key mode (`XAI_API_KEY`) remains
  available. No credential is ever pasted.
- **Live model catalog**: the picker merges the account's `/models` listing
  over the built-in table with a five-minute cache, so newly served models
  appear without a plugin release.
- **Teardown gate**: pending device polls and token rotations are cancelled
  when the plugin unloads and never persist a login afterwards; the web-search
  model is read per call so a settings save applies to the next search.
- **Subscription web search**: a `grok` web-search provider on the harness
  web seam (one `/responses` call with the server-side `web_search` tool,
  citations from `url_citation` annotations) that owns Grok-model sessions
  under session-aware provider selection, so `web_search` no longer fails
  with "no API key" on Grok conversations.
- **Models settings row**: a Grok account row at the bottom of
  Settings → Models with sign-in state, account e-mail, expiry, and sign-out.
- **Session-gated Host routes** under `/grok-balance`: the raw Web routes
  re-use the connection carrier's browser-session authentication
  (`connection.requestRejection`), answering 401/403 to untrusted peers.
- Host modules for the full chain: shared-store persistence, device-flow
  OAuth with discovery caching, account-surface normalizers, snapshot
  aggregation, and the web-search provider — with offline unit tests for
  every module and integration coverage of the real route table.
