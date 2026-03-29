import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSignedWebhookUrl, formatWeComTaskMarkdown } from '../src/adapters/wecom.js';

test('buildSignedWebhookUrl adds timestamp and sign', () => {
  const url = buildSignedWebhookUrl('https://example.com/webhook', 'secret', 1700000000000);
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('timestamp'), '1700000000');
  assert.ok(parsed.searchParams.get('sign'));
});

test('formatWeComTaskMarkdown includes task data', () => {
  const message = formatWeComTaskMarkdown({
    id: 'task-1',
    agentType: 'claude-code',
    title: 'Claude run',
    status: 'running',
    workspacePath: '/workspace',
    summary: 'working',
    currentInstruction: 'write tests',
  });

  assert.equal(message.msgtype, 'markdown');
  assert.match(message.markdown.content, /Claude Code/);
  assert.match(message.markdown.content, /Claude run/);
  assert.match(message.markdown.content, /write tests/);
});
