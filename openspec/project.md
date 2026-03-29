# Project Context

## Purpose
Build an AI task execution control plane that keeps Codex-style agents observable and controllable through enterprise messaging channels, starting with WeCom.

## Tech Stack
- Node.js 22
- Plain JavaScript ES modules
- Built-in `node:test` for tests
- JSON file persistence for the first release
- Adapter-based integrations for agents and IM channels
- Cloudflare Tunnel for automatic public callback exposure during local development

## Project Conventions

### Code Style
Use explicit domain names, small modules, and adapter boundaries. Keep notification formatting separate from task orchestration logic. Prefer ASCII, deterministic helpers, and small pure functions where possible.

### Architecture Patterns
Use a core orchestration layer with pluggable agent adapters and pluggable IM adapters. Persist task state, event history, notification history, and reply history so tasks can resume after human input. Prefer a user-provided public callback URL when available, and fall back to a local Cloudflare Tunnel bootstrap when it is not.

### Testing Strategy
Cover state transitions, event deduplication, notification idempotency, reply parsing, and adapter contracts. Add integration tests for the first supported IM channel.

### Git Workflow
Use OpenSpec changes for capability work. Implement only after the proposal is approved.

## Domain Context
The first product slice is Codex task notifications and command replies over WeCom. The next slice should add Claude Code as another agent adapter without changing the core control plane.

## Important Constraints
- Must support asynchronous execution and human-in-the-loop replies
- Must avoid duplicate notifications and duplicate command execution
- Must preserve an audit trail for task status and user replies
- Must keep agent providers isolated behind adapters
- Must keep the callback service bound to localhost and expose only the callback route through the tunnel

## External Dependencies
- Enterprise WeCom webhook or bot APIs
- Codex task execution environment
- Future Claude Code adapter integration
- Cloudflare Tunnel / cloudflared for automatic callback exposure
