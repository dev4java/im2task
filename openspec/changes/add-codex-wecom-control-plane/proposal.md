# Change: Add a Codex to WeCom control plane

## Why
The current workflow for AI agents is not observable when the operator is away from the terminal. We need a notification and reply loop that pushes Codex task progress to WeCom and allows the operator to send follow-up commands back to the agent.

## What Changes
- Add a task control plane for agent execution events.
- Add WeCom notifications for task start, progress, blocked, success, and failure states.
- Add WeCom reply intake so operator messages can resume, redirect, or pause a running task.
- Persist task state, notification history, and reply history for traceability and recovery.
- Introduce an adapter-based design so Claude Code can be added as a second agent without changing the control plane.
- Add Cloudflare Tunnel bootstrap so local development can expose the callback endpoint automatically when the user does not already have a public HTTPS URL.
- Prefer a user-provided public callback URL when one is available.
- Generate WeCom application entry pages and both `数据回调 URL` and `指令回调 URL` automatically so the developer center fields can be filled consistently from the same bootstrap output.

## Impact
- Affected specs: `agent-im-control-plane`
- Affected code: task orchestration layer, Codex adapter, WeCom adapter, persistence, reply parser, tunnel bootstrap, WeCom pages, and tests
