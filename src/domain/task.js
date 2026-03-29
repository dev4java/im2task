export const TaskStatus = Object.freeze({
  CREATED: 'created',
  RUNNING: 'running',
  BLOCKED: 'blocked',
  WAITING_FOR_USER: 'waiting_for_user',
  PAUSED: 'paused',
  COMPLETED: 'completed',
  FAILED: 'failed',
});

export const AgentEventType = Object.freeze({
  STARTED: 'started',
  PROGRESS: 'progress',
  BLOCKED: 'blocked',
  NEEDS_HUMAN_INPUT: 'needs_human_input',
  COMPLETED: 'completed',
  FAILED: 'failed',
});

const terminalStates = new Set([TaskStatus.COMPLETED, TaskStatus.FAILED]);

export function createTask({
  id,
  agentType,
  title,
  workspacePath = null,
  status = TaskStatus.CREATED,
  summary = '',
  currentInstruction = '',
  metadata = {},
  createdAt,
  updatedAt,
}) {
  const now = createdAt ?? new Date().toISOString();
  return {
    id,
    agentType,
    title,
    workspacePath,
    status,
    summary,
    currentInstruction,
    metadata: { ...metadata },
    createdAt: now,
    updatedAt: updatedAt ?? now,
    completedAt: null,
    pausedAt: null,
    blockedAt: null,
    lastEventId: null,
    lastNotifiedEventKey: null,
    pendingCommand: null,
  };
}

export function applyAgentEvent(task, event) {
  const updated = cloneTask(task);
  const now = event.occurredAt ?? new Date().toISOString();

  updated.agentType = event.agentType ?? updated.agentType;
  updated.title = event.title ?? updated.title;
  updated.workspacePath = event.workspacePath ?? updated.workspacePath;
  updated.summary = event.summary ?? updated.summary;
  updated.metadata = {
    ...updated.metadata,
    ...(event.metadata ?? {}),
  };
  updated.lastEventId = event.eventId ?? updated.lastEventId;
  updated.updatedAt = now;

  switch (event.eventType) {
    case AgentEventType.STARTED:
      updated.status = TaskStatus.RUNNING;
      updated.pendingCommand = null;
      break;
    case AgentEventType.PROGRESS:
      if (!terminalStates.has(updated.status)) {
        updated.status = TaskStatus.RUNNING;
      }
      break;
    case AgentEventType.BLOCKED:
      updated.status = TaskStatus.BLOCKED;
      updated.blockedAt = now;
      updated.pendingCommand = null;
      if (event.blockedReason) {
        updated.metadata = { ...updated.metadata, blockedReason: event.blockedReason };
      }
      break;
    case AgentEventType.NEEDS_HUMAN_INPUT:
      updated.status = TaskStatus.WAITING_FOR_USER;
      updated.pendingCommand = null;
      if (event.blockedReason) {
        updated.metadata = { ...updated.metadata, blockedReason: event.blockedReason };
      }
      break;
    case AgentEventType.COMPLETED:
      updated.status = TaskStatus.COMPLETED;
      updated.completedAt = now;
      updated.pendingCommand = null;
      if (event.summary) {
        updated.summary = event.summary;
      }
      break;
    case AgentEventType.FAILED:
      updated.status = TaskStatus.FAILED;
      updated.completedAt = now;
      updated.pendingCommand = null;
      if (event.error) {
        updated.metadata = { ...updated.metadata, error: event.error };
      }
      break;
    default:
      break;
  }

  return updated;
}

export function applyOperatorCommand(task, command) {
  const updated = cloneTask(task);
  const now = command.occurredAt ?? new Date().toISOString();

  updated.updatedAt = now;
  updated.pendingCommand = command;

  switch (command.commandType) {
    case 'continue':
      if (!terminalStates.has(updated.status)) {
        updated.status = TaskStatus.RUNNING;
      }
      break;
    case 'pause':
      updated.status = TaskStatus.PAUSED;
      updated.pausedAt = now;
      break;
    case 'redirect':
      if (!terminalStates.has(updated.status)) {
        updated.status = TaskStatus.RUNNING;
      }
      if (command.instruction) {
        updated.currentInstruction = command.instruction;
      }
      break;
    case 'summarize':
      break;
    default:
      break;
  }

  if (command.userId) {
    updated.metadata = {
      ...updated.metadata,
      ownerUserId: command.userId,
      lastActorUserId: command.userId,
    };
  }

  return updated;
}

export function cloneTask(task) {
  return {
    ...task,
    metadata: { ...(task.metadata ?? {}) },
    pendingCommand: task.pendingCommand ? { ...task.pendingCommand } : null,
  };
}
