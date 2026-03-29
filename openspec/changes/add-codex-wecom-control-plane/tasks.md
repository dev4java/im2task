## 1. Foundation
- [x] 1.1 Define the agent task domain model and task state machine
- [x] 1.2 Define notification and reply event contracts
- [x] 1.3 Add persistence for tasks, notifications, and replies

## 2. WeCom Integration
- [x] 2.1 Implement the WeCom outbound notification adapter
- [x] 2.2 Implement the WeCom inbound callback or webhook receiver
- [x] 2.3 Implement command parsing for reply actions such as continue, pause, and redirect

## 3. Codex Integration
- [x] 3.1 Implement the Codex adapter that emits task lifecycle events
- [x] 3.2 Wire Codex events into the orchestration layer
- [x] 3.3 Resume or continue tasks after user replies

## 4. Quality
- [x] 4.1 Add unit tests for state transitions and command parsing
- [x] 4.2 Add integration tests for the WeCom adapter flow
- [x] 4.3 Validate the change with `openspec validate --strict`

## 5. Cloudflare Bootstrap
- [x] 5.1 Prefer a user-provided public HTTPS callback URL when available
- [x] 5.2 Auto-generate callback token and AES key for local bootstrap
- [x] 5.3 Start a Cloudflare Tunnel automatically when no public callback URL is provided
- [x] 5.4 Write the generated callback settings to `.generated/wecom-dev.env`

## 6. WeCom Entry Pages
- [x] 6.1 Expose application home, desktop home, business settings, and install completion pages
- [x] 6.2 Generate data callback and command callback URLs from the same base URL
- [x] 6.3 Document which WeCom backend fields should use each generated URL

## 7. Claude Code Integration
- [x] 7.1 Implement a Claude Code runner that emits the same lifecycle events as Codex
- [x] 7.2 Reuse the shared orchestration and WeCom notification pipeline for Claude Code tasks
- [x] 7.3 Add CLI and tests for Claude Code event normalization and task labeling
