import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { FileTaskStore } from '../src/core/store.js';
import { TaskOrchestrator } from '../src/core/orchestrator.js';

test('recordAgentEvent creates a task and notifies once', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'im2task-'));
  const store = new FileTaskStore({ filePath: path.join(dir, 'state.json') });
  await store.init();

  const sent = [];
  const orchestrator = new TaskOrchestrator({
    store,
    notifier: {
      async send(message) {
        sent.push(message);
      },
    },
    idFactory: () => 'fixed-id',
    now: () => '2026-03-29T00:00:00.000Z',
  });

  const first = await orchestrator.recordAgentEvent({
    eventType: 'started',
    taskId: 'task-1',
    title: 'Implement WeCom bridge',
    summary: 'Task started',
  });

  assert.equal(first.task.status, 'running');
  assert.equal(sent.length, 1);

  const second = await orchestrator.recordAgentEvent({
    eventType: 'started',
    taskId: 'task-1',
    title: 'Implement WeCom bridge',
    summary: 'Task started',
  });

  assert.equal(second.task.status, 'running');
  assert.equal(sent.length, 1);

  const state = JSON.parse(await fs.readFile(path.join(dir, 'state.json'), 'utf8'));
  assert.equal(state.events.length, 1);
  assert.equal(state.notifications.length, 1);
});

test('handleOperatorReply updates task and dispatches command', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'im2task-'));
  const store = new FileTaskStore({ filePath: path.join(dir, 'state.json') });
  await store.init();

  await store.upsertTask({
    id: 'task-2',
    agentType: 'codex',
    title: 'Build adapter',
    workspacePath: '/tmp/workspace',
    status: 'waiting_for_user',
    summary: '',
    currentInstruction: '',
    metadata: {},
    createdAt: '2026-03-29T00:00:00.000Z',
    updatedAt: '2026-03-29T00:00:00.000Z',
    completedAt: null,
    pausedAt: null,
    blockedAt: null,
    lastEventId: null,
    lastNotifiedEventKey: null,
    pendingCommand: null,
  });

  let dispatched = null;
  const orchestrator = new TaskOrchestrator({
    store,
    notifier: null,
    commandDispatcher: async (payload) => {
      dispatched = payload;
    },
    now: () => '2026-03-29T00:00:00.000Z',
  });

  const result = await orchestrator.handleOperatorReply({
    taskId: 'task-2',
    content: '改成先写测试',
    userId: 'u-1',
  });

  assert.equal(result.command.commandType, 'redirect');
  assert.equal(result.task.currentInstruction, '先写测试');
  assert.equal(result.task.status, 'running');
  assert.ok(dispatched);
  assert.equal(dispatched.command.commandType, 'redirect');
});
