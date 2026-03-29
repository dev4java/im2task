# im2task

AI task execution control plane for Codex, Claude Code, and WeCom.

## What this does

- Runs Codex or Claude Code non-interactively
- Streams agent lifecycle events into a task store
- Pushes task updates to WeCom
- Accepts operator replies and turns them into task commands

## Quick start

```bash
npm install
npm run dev:wecom
```

## Environment variables

- `WECOM_WEBHOOK_URL`: required for outbound WeCom messages
- `WECOM_WEBHOOK_SECRET`: optional signing secret for WeCom robot webhooks
- `WECOM_CHANNEL`: set to `app` to prefer enterprise app delivery, `auto` by default
- `WECOM_CORP_ID`: enterprise WeCom corp ID for callback decryption and app delivery
- `WECOM_CORP_SECRET`: enterprise WeCom app secret for outbound app messages
- `WECOM_AGENT_ID`: enterprise WeCom app AgentId for outbound app messages
- `WECOM_RECIPIENT_USERID`: default user ID for outbound app messages
- `WECOM_APP_NAME`: application name used for generated WeCom pages and output, defaults to `游骑兵`
- `WECOM_CALLBACK_PUBLIC_URL`: optional existing `https://...` callback base URL; if omitted, Cloudflare Tunnel is started automatically
- `WECOM_BASE_DOMAIN`: optional bare domain name such as `ragent.online`; used to print and persist the suggested production callback URL
- `WECOM_PUBLIC_SUBDOMAIN`: optional subdomain used with `WECOM_BASE_DOMAIN`, defaults to `wecom`
- `WECOM_CALLBACK_PATH`: optional callback path, defaults to `/webhooks/wecom/callback`
- `WECOM_CALLBACK_TOKEN`: optional callback token; if omitted, one is generated automatically
- `WECOM_CALLBACK_AES_KEY`: optional callback AES key; if omitted, one is generated automatically
- `WECOM_DATA_CALLBACK_PATH`: optional data callback path, defaults to `/wecom/callback/data`
- `WECOM_COMMAND_CALLBACK_PATH`: optional command callback path, defaults to `/wecom/callback/command`
- `TASK_STORE_PATH`: optional JSON store path, defaults to `data/state.json`
- `TASK_WORKSPACE`: optional working directory for agent runs
- `CODEX_BINARY`: optional Codex CLI path, defaults to `codex`
- `CODEX_FULL_AUTO`: set to `false` to disable `--full-auto`
- `CODEX_SKIP_GIT_REPO_CHECK`: set to `false` to keep the repo check
- `CODEX_EPHEMERAL`: set to `false` to persist Codex sessions
- `CLAUDE_CODE_BINARY`: optional Claude Code CLI path, defaults to `claude`
- `CLAUDE_CODE_ARGS`: optional JSON array or space-separated extra args for Claude Code
- `CLAUDE_CODE_EXTRA_ARGS`: alias for `CLAUDE_CODE_ARGS`

## Commands

- `npm start`: starts the lightweight HTTP server for task events and reply intake
- `npm run codex -- "<prompt>"`: runs a Codex task and sends WeCom updates
- `npm run claude -- "<prompt>"`: runs a Claude Code task and sends WeCom updates
- `npm run dev:wecom`: starts the local server and either uses your provided HTTPS callback URL or boots a Cloudflare Tunnel automatically, while also generating the WeCom pages and callback URLs

## WeCom note

The current implementation supports both:

- outbound WeCom robot webhooks
- enterprise app delivery with callback + reply handling

If `WECOM_CALLBACK_PUBLIC_URL` is not provided, the project will start a Cloudflare Tunnel automatically and print the generated public callback URL.
If `WECOM_BASE_DOMAIN` is set, the bootstrap also prints a suggested production URL such as `https://wecom.ragent.online` for the eventual DNS cutover.
The bootstrap also writes local-only runtime values to `.generated/wecom-dev.env`; keep that file out of version control.
The generated env file also records the callback host and the suggested tunnel target host for the current bootstrap.

The bootstrap step also writes `.generated/wecom-dev.env` with the generated callback token, AES key, public URL, and full callback URL.
It also generates application home, desktop home, business settings, install-complete, data callback, and command callback URLs for WeCom后台填写.
The JSON task store defaults to `data/state.json`; treat it as local runtime state unless you explicitly override `TASK_STORE_PATH`.

Security notes:

- The tunnel URL is public while the process is running.
- Only the callback route should be exposed; keep unrelated local services off the same port.
- Callback requests are verified with `msg_signature` and decrypted with `EncodingAESKey` before any command is accepted.
- Stop the tunnel when you are done testing.
