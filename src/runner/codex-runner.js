import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { AgentEventType } from '../domain/task.js';
import { parseCodexStreamLine, summarizeCodexMessage } from '../adapters/codex-stream.js';

export class CodexRunner {
  constructor({
    orchestrator,
    codexBinary = process.env.CODEX_BINARY ?? 'codex',
    cwd = process.cwd(),
    useFullAuto = process.env.CODEX_FULL_AUTO !== 'false',
    skipGitRepoCheck = process.env.CODEX_SKIP_GIT_REPO_CHECK !== 'false',
    ephemeral = process.env.CODEX_EPHEMERAL !== 'false',
    extraArgs = [],
  }) {
    this.orchestrator = orchestrator;
    this.codexBinary = codexBinary;
    this.cwd = cwd;
    this.useFullAuto = useFullAuto;
    this.skipGitRepoCheck = skipGitRepoCheck;
    this.ephemeral = ephemeral;
    this.extraArgs = extraArgs;
  }

  async run(prompt, { title = null, taskId = null } = {}) {
    const resolvedTaskId = taskId ?? crypto.randomUUID();
    const taskTitle = title ?? (summarizeCodexMessage(prompt, 80) || 'Codex task');
    const args = ['exec', '--json'];

    if (this.useFullAuto) {
      args.push('--full-auto');
    }
    if (this.skipGitRepoCheck) {
      args.push('--skip-git-repo-check');
    }
    if (this.ephemeral) {
      args.push('--ephemeral');
    }

    args.push(...this.extraArgs);
    args.push(prompt);

    const child = spawn(this.codexBinary, args, {
      cwd: this.cwd,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const stdout = readline.createInterface({ input: child.stdout });
    const stderr = readline.createInterface({ input: child.stderr });
    let lastAssistantMessage = '';
    let threadId = null;

    stdout.on('line', (line) => {
      const event = parseCodexStreamLine(line);
      if (!event) {
        return;
      }

      void this._handleCodexEvent({
        taskId: resolvedTaskId,
        taskTitle,
        prompt,
        event,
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
        agentType: 'codex',
        title: taskTitle,
        summary: `Codex exited with code ${exitCode}`,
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

  async _handleCodexEvent({ taskId, taskTitle, prompt, event, state }) {
    const updates = {};
    const metadata = {
      prompt,
      threadId: state.threadId,
      rawType: event.type,
    };

    switch (event.type) {
      case 'thread.started':
        updates.threadId = event.thread_id ?? event.threadId ?? null;
        break;
      case 'turn.started':
        await this.orchestrator.recordAgentEvent({
          taskId,
          eventType: AgentEventType.STARTED,
          agentType: 'codex',
          title: taskTitle,
          summary: 'Codex turn started',
          metadata,
        });
        break;
      case 'item.completed':
        if (event.item?.type === 'agent_message') {
          const message = event.item.text ?? '';
          updates.lastAssistantMessage = message;
          await this.orchestrator.recordAgentEvent({
            taskId,
            eventType: AgentEventType.PROGRESS,
            agentType: 'codex',
            title: taskTitle,
            summary: summarizeCodexMessage(message),
            details: message,
            metadata,
          });
        }
        break;
      case 'turn.completed':
        await this.orchestrator.recordAgentEvent({
          taskId,
          eventType: AgentEventType.COMPLETED,
          agentType: 'codex',
          title: taskTitle,
          summary: summarizeTurnCompletion(event, state.lastAssistantMessage),
          metadata: {
            ...metadata,
            usage: event.usage ?? null,
          },
        });
        break;
      case 'error':
        await this.orchestrator.recordAgentEvent({
          taskId,
          eventType: AgentEventType.BLOCKED,
          agentType: 'codex',
          title: taskTitle,
          summary: event.message ?? 'Codex stream error',
          blockedReason: event.message ?? 'Codex stream error',
          metadata,
        });
        break;
      default:
        break;
    }

    return updates;
  }
}

function summarizeTurnCompletion(event, lastAssistantMessage) {
  if (lastAssistantMessage) {
    return summarizeCodexMessage(lastAssistantMessage, 160);
  }
  if (event?.usage) {
    return `Codex turn completed with usage ${JSON.stringify(event.usage)}`;
  }
  return 'Codex turn completed';
}
