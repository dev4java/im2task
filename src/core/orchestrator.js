import crypto from 'node:crypto';
import { AgentEventType, applyAgentEvent, applyOperatorCommand, createTask } from '../domain/task.js';
import { formatAgentLabel } from '../domain/agents.js';
import { parseOperatorCommand } from '../domain/commands.js';

export class TaskOrchestrator {
  constructor({
    store,
    notifier = null,
    commandDispatcher = null,
    now = () => new Date().toISOString(),
    idFactory = () => crypto.randomUUID(),
  }) {
    this.store = store;
    this.notifier = notifier;
    this.commandDispatcher = commandDispatcher;
    this.now = now;
    this.idFactory = idFactory;
  }

  async recordAgentEvent(input) {
    const event = normalizeAgentEvent(input, this.now);
    const existingTask = event.taskId
      ? await this.store.getTask(event.taskId)
      : null;
    const taskId = event.taskId ?? existingTask?.id ?? this.idFactory();
    const baseTask = existingTask ?? createTask({
      id: taskId,
      agentType: event.agentType,
      title: event.title ?? 'Untitled task',
      workspacePath: event.workspacePath ?? null,
      metadata: event.metadata ?? {},
      createdAt: event.occurredAt,
      updatedAt: event.occurredAt,
    });

    const task = applyAgentEvent(baseTask, {
      ...event,
      taskId,
    });

    const eventDedupKey = createEventDedupKey(task.id, event);
    const existingEvent = await this.store.findEventByKey(eventDedupKey);
    if (!existingEvent) {
      await this.store.appendEvent({
        id: this.idFactory(),
        taskId: task.id,
        eventId: event.eventId ?? null,
        eventType: event.eventType,
        agentType: event.agentType,
        title: event.title ?? null,
        summary: event.summary ?? '',
        details: event.details ?? '',
        workspacePath: event.workspacePath ?? null,
        blockedReason: event.blockedReason ?? null,
        error: event.error ?? null,
        metadata: event.metadata ?? {},
        occurredAt: event.occurredAt,
        dedupKey: eventDedupKey,
      });
    }

    await this.store.upsertTask(task);

    const shouldNotify = shouldNotifyForEvent(event.eventType);
    let notification = null;
    if (shouldNotify) {
      const alreadyNotified = await this.store.findNotificationByKey(eventDedupKey);
      if (!alreadyNotified) {
        const message = buildAgentNotification(task, event);
        const recipientUserId = task.metadata?.ownerUserId ?? task.metadata?.lastActorUserId ?? null;
        notification = {
          id: this.idFactory(),
          taskId: task.id,
          eventId: event.eventId ?? null,
          eventType: event.eventType,
          dedupKey: eventDedupKey,
          message,
          channel: 'wecom',
          recipientUserId,
          createdAt: event.occurredAt,
          sentAt: null,
          deliveryStatus: 'pending',
        };

        if (this.notifier) {
          const sendResult = await this.notifier.send(message, {
            task,
            event,
            recipientUserId,
          });
          notification.sentAt = this.now();
          notification.deliveryStatus = sendResult?.skipped ? 'skipped' : 'sent';
          notification.deliveryDetails = sendResult ?? null;
        } else {
          notification.deliveryStatus = 'skipped';
        }

        await this.store.appendNotification(notification);
      }
    }

    return { task, notification };
  }

  async handleOperatorReply(input) {
    const reply = normalizeOperatorReply(input, this.now);
    const task = await this.resolveReplyTask(reply);
    if (!task) {
      throw new Error(reply.userId ? `No active task found for user ${reply.userId}` : 'Operator reply requires taskId');
    }

    const command = parseOperatorCommand(reply.content);
    const recordedReply = {
      id: this.idFactory(),
      taskId: task.id,
      userId: reply.userId ?? null,
      content: reply.content,
      rawPayload: reply.rawPayload ?? null,
      commandType: command.commandType,
      createdAt: reply.occurredAt,
    };

    await this.store.appendReply(recordedReply);

    const nextTask = applyOperatorCommand(task, {
      ...command,
      userId: reply.userId ?? null,
      occurredAt: reply.occurredAt,
    });
    await this.store.upsertTask(nextTask);

    const ackMessage = buildOperatorAck(nextTask, command, reply);
    if (this.notifier) {
      await this.notifier.send(ackMessage, {
        task: nextTask,
        reply: recordedReply,
        command,
        recipientUserId: reply.userId ?? nextTask.metadata?.ownerUserId ?? null,
      });
    }

    if (this.commandDispatcher && command.commandType !== 'unknown') {
      await this.commandDispatcher({
        task: nextTask,
        reply: recordedReply,
        command,
      });
    }

    return {
      task: nextTask,
      reply: recordedReply,
      command,
      ackMessage,
    };
  }

  async resolveReplyTask(reply) {
    if (reply.taskId) {
      return this.store.getTask(reply.taskId);
    }

    if (reply.userId) {
      return this.store.findMostRecentTaskByRecipient(reply.userId);
    }

    return null;
  }
}

function normalizeAgentEvent(input, now) {
  return {
    taskId: input.taskId ?? null,
    eventId: input.eventId ?? null,
    eventType: input.eventType,
    agentType: input.agentType ?? 'codex',
    title: input.title ?? null,
    summary: input.summary ?? '',
    details: input.details ?? '',
    workspacePath: input.workspacePath ?? null,
    blockedReason: input.blockedReason ?? null,
    error: input.error ?? null,
    metadata: input.metadata ?? {},
    occurredAt: input.occurredAt ?? now(),
  };
}

function normalizeOperatorReply(input, now) {
  return {
    taskId: input.taskId ?? input.task_id ?? null,
    userId: input.userId ?? input.user_id ?? null,
    content: input.content ?? input.text ?? '',
    rawPayload: input.rawPayload ?? input.raw_payload ?? input,
    occurredAt: input.occurredAt ?? now(),
  };
}

function shouldNotifyForEvent(eventType) {
  return new Set([
    AgentEventType.STARTED,
    AgentEventType.PROGRESS,
    AgentEventType.BLOCKED,
    AgentEventType.NEEDS_HUMAN_INPUT,
    AgentEventType.COMPLETED,
    AgentEventType.FAILED,
  ]).has(eventType);
}

function createEventDedupKey(taskId, event) {
  const hash = crypto.createHash('sha256');
  hash.update(JSON.stringify({
    taskId,
    eventId: event.eventId ?? null,
    eventType: event.eventType,
    title: event.title ?? null,
    summary: event.summary ?? '',
    details: event.details ?? '',
    blockedReason: event.blockedReason ?? null,
    error: event.error ?? null,
  }));
  return hash.digest('hex');
}

function buildAgentNotification(task, event) {
  const lines = [
    `# ${formatAgentLabel(task.agentType)} Task Update`,
    `- Task: ${task.title}`,
    `- ID: ${task.id}`,
    `- Status: ${task.status}`,
  ];

  if (task.workspacePath) {
    lines.push(`- Workspace: ${task.workspacePath}`);
  }

  if (event.summary) {
    lines.push(`- Summary: ${event.summary}`);
  }

  if (event.blockedReason) {
    lines.push(`- Blocked: ${event.blockedReason}`);
  }

  if (event.error) {
    lines.push(`- Error: ${event.error}`);
  }

  lines.push(`- Event: ${event.eventType}`);

  return {
    msgtype: 'markdown',
    markdown: {
      content: lines.join('\n'),
    },
  };
}

function buildOperatorAck(task, command, reply) {
  const lines = [
    `# Command Received`,
    `- Task: ${task.title}`,
    `- ID: ${task.id}`,
    `- Command: ${command.commandType}`,
  ];

  if (command.instruction) {
    lines.push(`- Instruction: ${command.instruction}`);
  }

  lines.push(`- Status: ${task.status}`);
  lines.push(`- Reply: ${reply.content}`);

  return {
    msgtype: 'markdown',
    markdown: {
      content: lines.join('\n'),
    },
  };
}
