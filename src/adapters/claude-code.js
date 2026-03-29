import { AgentEventType } from '../domain/task.js';

export function normalizeClaudeCodeEvent(input) {
  const rawType = input.eventType ?? input.status ?? input.kind ?? input.type ?? '';
  const eventType = normalizeEventType(rawType);
  return {
    taskId: input.taskId ?? input.task_id ?? null,
    eventId: input.eventId ?? input.event_id ?? null,
    eventType,
    agentType: 'claude-code',
    title: input.title ?? input.taskTitle ?? input.promptTitle ?? null,
    summary: input.summary ?? input.message ?? input.text ?? '',
    details: input.details ?? input.output ?? input.content ?? '',
    workspacePath: input.workspacePath ?? input.workspace_path ?? null,
    blockedReason: input.blockedReason ?? input.blocked_reason ?? null,
    error: input.error ?? null,
    metadata: input.metadata ?? {},
    occurredAt: input.occurredAt ?? input.occurred_at ?? null,
    rawType,
  };
}

export function normalizeEventType(value) {
  const text = String(value ?? '').toLowerCase();
  if (['start', 'started', 'running', 'run', 'session.started', 'turn.started'].includes(text)) {
    return AgentEventType.STARTED;
  }
  if (['progress', 'update', 'updated', 'item.completed', 'assistant_message', 'assistant.message'].includes(text)) {
    return AgentEventType.PROGRESS;
  }
  if (['blocked', 'block', 'paused', 'waiting', 'waiting_for_user'].includes(text)) {
    return AgentEventType.BLOCKED;
  }
  if (['needs_human_input', 'needs-human-input', 'human_input', 'human-input'].includes(text)) {
    return AgentEventType.NEEDS_HUMAN_INPUT;
  }
  if (['complete', 'completed', 'success', 'done', 'finish', 'finished', 'turn.completed', 'session.completed'].includes(text)) {
    return AgentEventType.COMPLETED;
  }
  if (['fail', 'failed', 'error'].includes(text)) return AgentEventType.FAILED;
  return text || AgentEventType.PROGRESS;
}
