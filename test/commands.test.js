import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOperatorCommand } from '../src/domain/commands.js';

test('parseOperatorCommand recognizes continue commands', () => {
  assert.equal(parseOperatorCommand('继续').commandType, 'continue');
  assert.equal(parseOperatorCommand('continue').commandType, 'continue');
});

test('parseOperatorCommand recognizes pause commands', () => {
  assert.equal(parseOperatorCommand('暂停').commandType, 'pause');
});

test('parseOperatorCommand recognizes redirect commands', () => {
  const command = parseOperatorCommand('改成先写测试');
  assert.equal(command.commandType, 'redirect');
  assert.equal(command.instruction, '先写测试');
});

test('parseOperatorCommand recognizes summarize commands', () => {
  assert.equal(parseOperatorCommand('总结一下').commandType, 'summarize');
});
