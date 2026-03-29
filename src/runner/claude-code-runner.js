import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { AgentEventType } from '../domain/task.js';
import { parseClaudeCodeStreamLine, summarizeClaudeCodeMessage } from '../adapters/claude-code-stream.js';
import { normalizeClaudeCodeEvent } from '../adapters/claude-code.js';

export class ClaudeCodeRunner {
  constructor({
    orchestrator,
    claudeCodeBinary = process.env.CLAUDE_CODE_BINARY ?? 'claude',
    cwd = process.cwd(),
    extraArgs = parseExtraArgs(process.env.CLAUDE_CODE_ARGS ?? process.env.CLAUDE_CODE_EXTRA_ARGS ?? ''),
  }) {
    this.orchestrator = orchestrator;
    this.claudeCodeBinary = claudeCodeBinary;
    this.cwd = cwd;
    this.extraArgs = extraArgs;
  }

  async run(prompt, { title = null, taskId = null } = {}) {
    const resolvedTaskId = taskId ?? crypto.randomUUID();
    const taskTitle = title ?? (summarizeClaudeCodeMessage(prompt, 80) || 'Claude Code task');
    const args = [...this.extraArgs, prompt];

    const child = spawn(this.claudeCodeBinary, args, {
      cwd: this.cwd,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const stdout = readline.createInterface({ input: child.stdout });
    const stderr = readline.createInterface({ input: child.stderr });
    let lastAssistantMessage = '';
    let threadId = null;

    stdout.on('line', (line) => {
      const rawEvent = parseClaudeCodeStreamLine(line);
      if (!rawEvent) {
        return;
      }

      void this._handleClaudeCodeEvent({
        taskId: resolvedTaskId,
        taskTitle,
        prompt,
        event: rawEvent,
        state: {
          threadId,
          lastAssistantMessage,
        },
      }).then((updates) => {
        if (updates.threadId) {
          threadId = updates.threadId;
        }
        if (typeof updates.lastAssistantMessage === 'string') {
          lastAssistantMessage = updates.lastAssistantMessage;
        }
      });
    });

    stderr.on('line', (line) => {
      process.stderr.write(`${line}\n`);
    });

    const exitCode = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });

    if (exitCode !== 0) {
      await this.orchestrator.recordAgentEvent({
        taskId: resolvedTaskId,
        eventType: AgentEventType.FAILED,
        agentType: 'claude-code',
        title: taskTitle,
        summary: `Claude Code exited with code ${exitCode}`,
        metadata: {
          prompt,
          threadId,
          exitCode,
        },
      });
    }

    return {
      taskId: resolvedTaskId,
      exitCode,
      threadId,
    };
  }

  async _handleClaudeCodeEvent({ taskId, taskTitle, prompt, event, state }) {
    const normalized = normalizeClaudeCodeEvent({
      ...event,
      taskId,
      title: taskTitle,
      metadata: {
        prompt,
        threadId: state.threadId,
        rawType: event.type ?? event.eventType ?? event.kind ?? null,
      },
    });

    const updates = {};
    const rawType = String(normalized.rawType ?? '').toLowerCase();

    if (rawType === 'thread.started') {
      updates.threadId = event.thread_id ?? event.threadId ?? null;
    }

    if (normalized.eventType === AgentEventType.STARTED) {
      await this.orchestrator.recordAgentEvent({
        taskId,
        eventType: AgentEventType.STARTED,
        agentType: 'claude-code',
        title: taskTitle,
        summary: 'Claude Code turn started',
        metadata: normalized.metadata,
      });
    } else if (normalized.eventType === AgentEventType.PROGRESS) {
      const message = normalized.details || normalized.summary || '';
      if (message) {
        updates.lastAssistantMessage = message;
      }
      await this.orchestrator.recordAgentEvent({
        taskId,
        eventType: AgentEventType.PROGRESS,
        agentType: 'claude-code',
        title: taskTitle,
        summary: summarizeClaudeCodeMessage(message),
        details: message,
        metadata: normalized.metadata,
      });
    } else if (normalized.eventType === AgentEventType.COMPLETED) {
      await this.orchestrator.recordAgentEvent({
        taskId,
        eventType: AgentEventType.COMPLETED,
        agentType: 'claude-code',
        title: taskTitle,
        summary: summarizeClaudeCodeMessage(
          state.lastAssistantMessage || normalized.summary || normalized.details || '',
          160,
        ),
        metadata: {
          ...normalized.metadata,
          usage: event.usage ?? null,
        },
      });
    } else if (normalized.eventType === AgentEventType.BLOCKED || normalized.eventType === AgentEventType.NEEDS_HUMAN_INPUT) {
      await this.orchestrator.recordAgentEvent({
        taskId,
        eventType: normalized.eventType,
        agentType: 'claude-code',
        title: taskTitle,
        summary: normalized.summary || normalized.details || 'Claude Code blocked',
        blockedReason: normalized.blockedReason || normalized.summary || normalized.details || 'Claude Code blocked',
        metadata: normalized.metadata,
      });
    } else if (normalized.eventType === AgentEventType.FAILED) {
      await this.orchestrator.recordAgentEvent({
        taskId,
        eventType: AgentEventType.FAILED,
        agentType: 'claude-code',
        title: taskTitle,
        summary: normalized.error || normalized.summary || 'Claude Code stream error',
        error: normalized.error || normalized.summary || 'Claude Code stream error',
        metadata: normalized.metadata,
      });
    }

    return updates;
  }
}

function parseExtraArgs(value) {
  const text = String(value ?? '').trim();
  if (!text) {
    return [];
  }

  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item));
    }
  } catch {
    // fall back to whitespace splitting
  }

  return text.split(/\s+/).filter(Boolean);
}
