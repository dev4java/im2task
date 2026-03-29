import { AgentEventType } from '../domain/task.js';

export function normalizeCodexEvent(input) {
  const eventType = normalizeEventType(input.eventType ?? input.status ?? input.kind);
  return {
    taskId: input.taskId ?? input.task_id ?? null,
    eventId: input.eventId ?? input.event_id ?? null,
    eventType,
    agentType: 'codex',
    title: input.title ?? input.taskTitle ?? null,
    summary: input.summary ?? input.message ?? '',
    details: input.details ?? input.output ?? '',
    workspacePath: input.workspacePath ?? input.workspace_path ?? null,
    blockedReason: input.blockedReason ?? input.blocked_reason ?? null,
    error: input.error ?? null,
    metadata: input.metadata ?? {},
    occurredAt: input.occurredAt ?? input.occurred_at ?? null,
  };
}

export function normalizeEventType(value) {
  const text = String(value ?? '').toLowerCase();
  if (['start', 'started', 'running', 'run'].includes(text)) return AgentEventType.STARTED;
  if (['progress', 'update', 'updated'].includes(text)) return AgentEventType.PROGRESS;
  if (['blocked', 'block'].includes(text)) return AgentEventType.BLOCKED;
  if (['needs_human_input', 'needs-human-input', 'human_input', 'human-input'].includes(text)) {
    return AgentEventType.NEEDS_HUMAN_INPUT;
  }
  if (['complete', 'completed', 'success', 'done', 'finish', 'finished'].includes(text)) {
    return AgentEventType.COMPLETED;
  }
  if (['fail', 'failed', 'error'].includes(text)) return AgentEventType.FAILED;
  return text || AgentEventType.PROGRESS;
}
