import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCodexStreamLine, summarizeCodexMessage } from '../src/adapters/codex-stream.js';

test('parseCodexStreamLine parses JSON lines and ignores noise', () => {
  assert.equal(parseCodexStreamLine('not json'), null);
  assert.equal(parseCodexStreamLine('{"type":"turn.started"}').type, 'turn.started');
});

test('summarizeCodexMessage truncates long text', () => {
  const summary = summarizeCodexMessage('a'.repeat(200), 20);
  assert.equal(summary.length, 20);
});
