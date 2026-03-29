## Context
We need a first-class control plane for AI agent work. The first supported provider is Codex, and the first supported channel is WeCom. The design also needs a second supported provider, Claude Code, that uses the same event model and control plane.

## Goals
- Push Codex task progress to WeCom in near real time
- Let the operator reply from WeCom to influence the same task
- Preserve task state and audit history
- Keep the system extensible for additional agent providers and IM channels

## Non-Goals
- Full multi-channel support in the first release
- Full natural-language understanding of every possible reply
- A visual dashboard or web console
- Deep agent autonomy beyond human-approved task continuation

## Architecture Overview
Use four layers:
- Core orchestration: owns task lifecycle, routing, and state transitions
- Agent adapters: translate Codex and later Claude Code events into the core event model
- IM adapters: translate the core notification model into WeCom messages and callbacks
- Storage: persists tasks, notifications, replies, and correlation IDs

## Key Decisions
- Keep providers behind adapter interfaces so the core never depends on a specific CLI or IM protocol
- Treat replies as commands with a small explicit vocabulary first
- Store every outbound notification and inbound reply with a shared task correlation ID
- Make notifications idempotent so retries do not spam the operator
- Prefer a caller-provided public callback URL when present
- Fall back to a local Cloudflare Tunnel quick tunnel when no public URL exists
- Keep the local server bound to `127.0.0.1` and expose only the callback route externally
- Generate app entry pages for home, desktop, settings, and install completion so the WeCom developer center has consistent URLs to register

## Task Model
Each task should carry:
- task ID
- provider name
- workspace or project reference
- current state
- last meaningful summary
- notification history
- reply history

## Message Flow
1. Codex emits a task event.
2. The orchestration layer updates the task state.
3. The WeCom adapter sends a summary message.
4. The operator replies in WeCom.
5. The reply receiver converts the message into a command.
6. The orchestration layer either resumes, redirects, or pauses the task.

## WeCom Considerations
- Start with one target group or bot
- Prefer a compact message format with task title, status, summary, and next action
- Treat reply parsing as command parsing, not open-ended chat, in the first release
- Auto-generate callback token and AES key for local bootstrap when they are not supplied
- Support both data callback and command callback endpoints using the same decryption and task correlation model

## Claude Code Extension Path
Claude Code is implemented as a second agent adapter that emits the same core lifecycle events. The control plane and WeCom layer should not need structural changes when that adapter is added.
