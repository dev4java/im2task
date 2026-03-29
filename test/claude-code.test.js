import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeClaudeCodeEvent, normalizeEventType } from '../src/adapters/claude-code.js';

test('normalizeClaudeCodeEvent maps Claude Code lifecycle events', () => {
  const started = normalizeClaudeCodeEvent({ type: 'turn.started', task_id: 'task-1' });
  assert.equal(started.agentType, 'claude-code');
  assert.equal(started.eventType, 'started');
  assert.equal(started.taskId, 'task-1');

  const finished = normalizeClaudeCodeEvent({ type: 'turn.completed', summary: 'done' });
  assert.equal(finished.eventType, 'completed');
  assert.equal(finished.summary, 'done');
});

test('normalizeEventType recognizes Claude Code aliases', () => {
  assert.equal(normalizeEventType('session.started'), 'started');
  assert.equal(normalizeEventType('assistant_message'), 'progress');
  assert.equal(normalizeEventType('turn.completed'), 'completed');
});
