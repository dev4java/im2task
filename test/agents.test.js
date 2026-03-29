import test from 'node:test';
import assert from 'node:assert/strict';
import { formatAgentLabel } from '../src/domain/agents.js';

test('formatAgentLabel humanizes known agent types', () => {
  assert.equal(formatAgentLabel('codex'), 'Codex');
  assert.equal(formatAgentLabel('claude-code'), 'Claude Code');
  assert.equal(formatAgentLabel('custom_agent'), 'Custom Agent');
});
