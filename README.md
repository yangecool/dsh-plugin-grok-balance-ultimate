# dsh-plugin-grok-balance-ultimate

[English](#english) | [中文](#中文)

<a id="english"></a>
Grok subscription integration for the DeepSeek Harness Web GUI: sign in with
your xAI account, watch usage on a dedicated page, search the web through the
subscription, and chat with Grok models — no API key pasted anywhere.

## What it does

- **OAuth login** through the xAI device flow (`auth.x.ai`): click **Sign in
  to Grok**, approve in the browser tab, done. The login is stored in the
  grok-build-compatible `~/.grok/auth.json` (one scope; other scopes are left
  untouched), so the native Grok CLI and this plugin share one session.
- **Usage page** shows the account's remaining subscription percentage,
  reset countdown, elapsed time, and local Token totals. Choose 7 or 14
  days to see input, cache hits, output and request counts. Expand
  **Settings → Billing and top-ups** for prepaid balance and USD history.
- **Grok model selector** shares a theme-aware pill with the credit ring.
  Tap the ring for the reset countdown, local Token count and SuperGrok console.
  On narrow screens, tap the Grok icon to open the model picker.
- **Grok models** appear under **Grok Build → Settings → Chat models**
  and on the Grok provider card in **Settings → Models**. **Refresh models**
  checks the signed-in account immediately and updates the DSH picker.
  The first successful check establishes a baseline in this browser. New
  entries sort first until you mark them read. Inference uses the subscription
  token or an explicitly configured API key (`XAI_API_KEY`).
- **Subscription web search** is available as a DSH search provider. It
  yields when a session uses another model route. DSH chooses among providers
  according to its own settings. Grok's separate native `web_search` tool
  takes precedence over the same-name function only on Grok requests when
  enabled. Disable native search to let DSH handle the function.
- **Hosted tools** run on xAI infrastructure. Web search is on by default.
  X search and cloud code execution are separate opt-ins in Settings.
  Remote execution is outside the DSH local command approval flow.
- **Models settings row**: a **Grok account** row at the bottom of
  Settings → Models mirrors the DeepSeek account row — sign-in state, account
  e-mail, expiry, sign-out.

## Grok Build 1.0.116 compatibility

- The credit popover shows **Last context** when the last response supplied
  both context counters. This is the retained input plus output for the current
  session and model. Usage totals still count the full call. The plugin keeps
  up to 128 readings in memory and hides readings after 24 hours.
- On the subscription route, a changed model-list ETag triggers a shared
  refresh. Updated output limits and larger context windows reach subsequent
  requests. Explicit model tables remain authoritative.
- A live model must advertise backend search for hosted web or X search.
  Otherwise the DSH web function stays available if the preset offers it.
  PTC keeps its single `run_code` entry. DSH manages MCP loading and approval.
- A confirmed loop in reasoning before any answer or tool activity can
  trigger one extra attempt per turn. DSH handles retries and image offload.
  When the request is too large, older image occurrences may be replaced by
  attachment references in the model's context.
- The plugin leaves global context metering, checkpoints and memory to DSH.
  It does not start Grok's daemon, copy native memory or run background models.

## Install

Supports DSH 0.4.0 starting with 0.4.0-rc.1 and the previous 0.2/0.3 range.
Tagged source and npm packages include the built client. Run `npm ci` to
install dependencies in a source checkout and rebuild after UI edits.

```sh
dsh plugin --profile web add /absolute/path/to/dsh-plugin-grok-balance-ultimate
```

Refresh the Web GUI (F5) after installing; the sidebar entry **Grok usage**
appears.

## First-time setup

1. Open the sidebar page **Grok usage**.
2. Click **Sign in to Grok**. A new browser tab opens the xAI consent page;
   the page shows the confirmation code and a countdown while the Host polls.
3. The page shows the plan and reset time. After a subscription chat
   reports usage, the daily chart starts filling in. The Grok provider
   appears on the Models page.

The plugin reads the account percentage from Grok Build billing. Token
counts come from the subscription adapter's reported Responses usage.
They cover this DSH home only, starting with the first recorded response.
API-key requests, standalone search, other clients and earlier activity
are excluded. Cached input is included in input and reasoning in output.
Missing days display a dash. The host writes only per-account daily counts
to `$DSH_HOME/grok-usage.sqlite`, keyed by a hash of the account and
principal. Each write prunes days outside the last 14 host calendar days.
No prompt, response text or access token is stored there.

## Configuration

Persisted in `$DSH_HOME/grok-balance.json`; editable from the page's settings
card.

| Key | Default | Meaning |
| --- | --- | --- |
| `refreshMinutes` | `30` | Background usage refresh interval. |
| `showIndicatorWhenLoggedOut` | `false` | Keep the composer ring mounted while signed out. |
| `webSearchEnabled` | `true` | Offer the Grok search provider to DSH. |
| `hostedWebSearchEnabled` | `true` | Use native web search in Grok Responses. Turn off to preserve the DSH function. |
| `xSearchEnabled` | `false` | Let Grok search public X posts. |
| `codeInterpreterEnabled` | `false` | Let Grok run code in an xAI sandbox. |
| `searchModel` | `grok-4.6` | Model used for the auxiliary search request. |
| `proxyUrl` | `""` | HTTP(S) proxy for all xAI traffic; empty honors the proxy environment. |

## How it works

- The Host half mounts same-origin routes under `/grok-balance` (status,
  login, login poll, logout, config, models, overview, context). Every route re-uses the
  connection carrier's browser-session gate, so a LAN peer that reaches the
  port cannot read account data.
- The OAuth flow follows grok-build's protocol: device code at
  `/oauth2/device/code`, token polling at the discovery-provided token
  endpoint, refresh-token rotation inside the final minute of the token TTL,
  and the `1.0.116` version header. Device requests and polling use the UI surface.
- Account surfaces live on the subscription proxy:
  `GET /billing?format=credits`, `GET /user?include=subscription`, and
  `GET /auto-topup-rule`. Responses are normalized defensively; a failing
  surface never blanks the page, and a total failure serves the last good
  snapshot marked stale.
- Web search issues one `POST /responses` request with the server-side
  `web_search` tool and collects `url_citation` annotations as sources; the
  search model is read per call, so a settings save applies immediately.
- The model picker merges the account's live `/models` listing over the
  built-in catalog (five-minute cache, last-good fallback), so a model the
  service starts serving appears without a plugin release. The page lists
  the chat models reported by the account and flags stale results. DSH keeps
  the built-in entries as fallbacks. A nonempty `providers.grok.models` table
  pins the catalog and disables automatic discovery. Model limits, input
  types and effort menus use the listing when available, otherwise defaults.
  Refreshing models does not submit a prompt or change the selected model.
- A device-code poll or token rotation still in flight when the plugin
  unloads is cancelled instead of persisting a login the dead fiber can no
  longer own.

## Security notes

- Tokens live in `~/.grok/auth.json` (mode 0600, the same file grok-build
  uses). They never enter the Harness settings document, a session log, or a
  plugin route response.
- Sign out before uninstalling. DSH has no uninstall callback; a removed
  plugin cannot delete its login. Without a sign-out, remove the plugin's
  scope entry from `~/.grok/auth.json` manually (or run `grok logout`).

## Troubleshooting

- **Login expires repeatedly** — the refresh token rotates on every refresh;
  if the native Grok CLI is signed in with the same scope, both clients share
  one login and refresh cooperatively. Signing out in one signs out both.
- **web_search says insufficient quota** — the subscription covers search;
  an API-key Grok deployment pays per search. Check the deployment mode.
- **No usage numbers** — the account surfaces need a Grok subscription
  (SuperGrok); a plain xAI API-key account has no billing document.

## Development

```sh
npm install --include=dev
npm run build:client   # bundle src/client -> lib/client.js (esbuild)
npm test               # node --test tests/host/*.test.mjs tests/client/*.test.mjs
```

## Known limits

- Usage data ends where xAI's surfaces end: no per-model breakdown, no MCP
  or tool usage, no reset-opportunity mechanics (there is nothing to reset).
- The composer ring shows the credit percent only; Grok has no multi-window
  quota like the BigModel Coding Plan.
- API-key inference mode sends a bare `Authorization: Bearer` header; the
  subscription handshake headers are subscription-only.

<a id="中文"></a>
# dsh-plugin-grok-balance-ultimate（中文）

Grok 订阅集成插件（DeepSeek Harness Web GUI）：用 xAI 账号 OAuth 登录，在独立页面查看用量，用订阅完成联网搜索，直接对话 Grok 模型——全程不需要粘贴任何 API key。

## 功能

- **OAuth 登录**：走 xAI 设备码流程（`auth.x.ai`），点击「登录 Grok」、在浏览器标签页确认即可。登录写入 grok-build 兼容的 `~/.grok/auth.json`（插件只占一个 scope，其它 scope 原样保留），原生 Grok CLI 与本插件共享同一会话。
- **用量页**展示套餐剩余额度、重置倒计时、时间进度和今日 Token，可切换近 7 天或 14 天，查看输入、缓存命中、输出和请求次数。预付余额、美元账单和自动充值在「设置 → 账单与充值」中展开。
- **输入框模型栏**将 Grok 模型和剩余额度放在同一个随主题切换的灰色胶囊内。点额度环可查看重置倒计时、今日 Token 和控制台入口。空间不足时，点 Grok 图标可切换模型。
- **对话模型**可在「Grok Build → 设置」或「设置 → 模型 → Grok」查看。点击「刷新模型」立即查询当前账号的模型并更新 DSH 选择器，不发起对话，也不会切换正在使用的模型。浏览器首次成功获取列表后记住已有型号，后续新增型号置顶显示，点击「全部已读」可清除标记。
- **模型能力**优先采用接口提供的上下文窗口、输出上限、图片输入和推理档位，缺失字段沿用已有默认值。模型目录按凭据缓存五分钟，刷新失败时保留上次结果。DSH 选择器保留内置型号作为后备。若已显式设置非空的 `providers.grok.models`，则只使用该配置。
- **订阅联网搜索**会向 DSH 注册 Grok 搜索服务。切换到其他模型后，它会让出搜索，具体服务由 DSH 按配置选择。Grok 对话另有独立的内置网页搜索开关，开启时同名工具只发送一次，关闭后保留 DSH 提供的搜索函数。
- **托管工具**在 xAI 端运行。网页搜索默认开启，X 搜索和云端代码执行默认关闭，可在设置中分别启用。云端执行不经过 DSH 本地命令审批。
- **模型设置横栏**：设置 → 模型 底部的「Grok 账号」横栏与 DeepSeek 账号横栏同款——登录状态、账号邮箱、有效期、退出登录。

## Grok Build 1.0.116 适配

- 点击输入框额度环可查看「上次上下文」。只有响应同时提供上下文输入和输出时才显示二者之和。用量页保留整次调用的累计统计。读数按账号、会话和模型隔离，仅在内存中保留最近 128 条，24 小时后不再显示。
- 订阅模型目录的 ETag 变化时，插件会自动刷新。新的输出上限和更大的上下文窗口会用于后续请求。手动固定的模型配置继续优先。
- 实时目录中的模型需要明确支持托管搜索，才能使用 xAI 的网页或 X 搜索。其余模型沿用 DSH 预设提供的网页搜索函数。PTC 只开放 `run_code`，MCP 加载和审批由 DSH 管理。
- 如果 Grok 在回答和调用工具前确认发生重复推理，每轮最多额外尝试一次。请求体超限时，通过 DSH 的图片卸载机制把较早的图片替换为附件引用。
- 全局上下文计量、会话压缩和历史由 DSH 管理。插件不启动 Grok 守护进程，不导入原生记忆，也不在后台调用模型整理会话。

## 安装

支持 DSH 0.4.0（从 0.4.0-rc.1 起），同时保留原有 0.2 和 0.3 版本范围。
Git 标签和 npm 包均包含前端文件。源码安装时运行 `npm ci`，修改界面后运行 `npm run build:client`。

```sh
dsh plugin --profile web add /dsh-plugin-grok-balance-ultimate 的绝对路径
```

安装后刷新 Web GUI（F5），侧边栏出现「Grok 用量」入口。

## 首次使用

1. 打开侧边栏「Grok 用量」页面。
2. 点击「登录 Grok」，新标签页打开 xAI 确认页；页面显示确认码与倒计时，Host 后台轮询。
3. 授权后即可查看套餐和重置时间。使用 Grok 订阅模型对话并收到用量后，趋势图开始记录。

套餐额度来自 Grok Build 账户接口。Token 来自本机 DSH 的 Grok 订阅模型响应，只统计开始记录后返回用量的请求，不包含 API Key 调用、独立联网搜索、其他客户端和此前历史。缓存命中包含在输入里，推理包含在输出里。没有记录的日期显示「—」。

插件按账户和身份的哈希值隔离每日统计，写入 `$DSH_HOME/grok-usage.sqlite`。每次写入时清理超出宿主最近 14 个自然日的记录。统计库不保存提示词、回答正文或访问令牌。

## 配置

保存在 `$DSH_HOME/grok-balance.json`，可在页面设置卡片修改。

| 键 | 默认 | 含义 |
| --- | --- | --- |
| `refreshMinutes` | `30` | 后台用量刷新间隔（分钟）。 |
| `showIndicatorWhenLoggedOut` | `false` | 未登录时也保留输入框额度环。 |
| `webSearchEnabled` | `true` | 向 DSH 提供 Grok 搜索服务。 |
| `hostedWebSearchEnabled` | `true` | 在 Grok 对话里使用 xAI 内置网页搜索。关闭后保留 DSH 提供的同名函数。 |
| `xSearchEnabled` | `false` | 允许 Grok 搜索 X 公开内容。 |
| `codeInterpreterEnabled` | `false` | 允许 Grok 在 xAI 沙箱运行代码。 |
| `searchModel` | `grok-4.6` | 辅助搜索请求使用的模型。 |
| `proxyUrl` | `""` | xAI 流量的 HTTP(S) 代理；留空时按代理环境变量。 |

## 工作原理

- Host 半边在 `/grok-balance` 下挂同源路由（status、login、login poll、logout、config、overview）。每条路由复用连接层的浏览器会话门禁，局域网内其它设备无法读取账户数据。
- OAuth 严格遵循 grok-build 协议：`/oauth2/device/code` 申请设备码、discovery 提供的 token 端点轮询、令牌到期前最后一分钟轮换 refresh token、版本头为 `1.0.116`。申请和轮询设备码时携带 `surface=ui`。
- 账户接口在订阅代理上：`GET /billing?format=credits`、`GET /user?include=subscription`、`GET /auto-topup-rule`。响应做防御式归一化；单个接口失败不会清空页面，整体失败时回退到标记为过期的最后一份好数据。
- 联网搜索发一次带服务端 `web_search` 工具的 `POST /responses` 请求，从 `url_citation` 注解提取引用来源。

## 安全说明

- 令牌只存在于 `~/.grok/auth.json`（0600，与 grok-build 同一文件）。不进 Harness 设置文档、不进会话日志、不进插件路由响应。
- 卸载前先退出登录。DSH 没有卸载回调，插件被移除后无法清理登录；若忘记退出，请手动删除 `~/.grok/auth.json` 中本插件的 scope 条目（或执行 `grok logout`）。

## 故障排查

- **登录频繁过期** —— refresh token 每次刷新都会轮换；若原生 Grok CLI 用同一 scope 登录，两个客户端共享同一登录并协同刷新，一端退出即两端退出。
- **web_search 提示配额不足** —— 订阅已包含搜索；API key 模式的 Grok 部署按次计费，请检查部署模式。
- **看不到用量** —— 账户接口需要 Grok 订阅（SuperGrok）；纯 xAI API key 账号没有账单文档。

## 开发

```sh
npm install --include=dev
npm run build:client   # 将 src/client 打包为 lib/client.js（esbuild）
npm test               # node --test tests/host/*.test.mjs tests/client/*.test.mjs
```

## 已知限制

- 用量数据止步于 xAI 的接口：没有按模型明细、没有 MCP/工具用量、没有重置机会机制（Grok 没有可重置的额度）。
- 输入框额度环只显示额度百分比；Grok 没有 BigModel 编程套餐那样的多时间窗配额。
- API key 推理模式只发裸 `Authorization: Bearer`；订阅握手头仅订阅模式使用。
