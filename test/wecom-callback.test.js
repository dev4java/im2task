import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWeComSignature,
  decryptWeComPayload,
  encryptWeComReply,
  parseWeComPayloadXml,
} from '../src/adapters/wecom-callback.js';

test('WeCom callback crypto round-trips payloads', () => {
  const token = 'token123';
  const encodingAesKey = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
  const receiveId = 'wx1234567890abcdef';
  const plaintextXml = [
    '<xml>',
    '<ToUserName><![CDATA[toUser]]></ToUserName>',
    '<FromUserName><![CDATA[fromUser]]></FromUserName>',
    '<CreateTime>1234567890</CreateTime>',
    '<MsgType><![CDATA[text]]></MsgType>',
    '<Content><![CDATA[continue]]></Content>',
    '<AgentID>1000002</AgentID>',
    '</xml>',
  ].join('');

  const { encrypted, msgSignature, timestamp, nonce } = encryptWeComReply({
    token,
    encodingAesKey,
    receiveId,
    replyXml: plaintextXml,
    timestamp: '1234567890',
    nonce: 'nonce123',
  });

  assert.equal(msgSignature, computeWeComSignature({
    token,
    timestamp,
    nonce,
    encrypt: encrypted,
  }));

  const decrypted = decryptWeComPayload({
    token,
    encodingAesKey,
    receiveId,
    msgSignature,
    timestamp,
    nonce,
    encrypt: encrypted,
  });

  assert.match(decrypted.message, /continue/);
  const parsed = parseWeComPayloadXml(decrypted.message);
  assert.equal(parsed.Content, 'continue');
  assert.equal(parsed.FromUserName, 'fromUser');
});
