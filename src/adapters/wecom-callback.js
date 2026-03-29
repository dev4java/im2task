import crypto from 'node:crypto';

export function verifyWeComUrl({
  token,
  encodingAesKey,
  receiveId,
  msgSignature,
  timestamp,
  nonce,
  echostr,
}) {
  const decrypted = decryptWeComPayload({
    token,
    encodingAesKey,
    receiveId,
    msgSignature,
    timestamp,
    nonce,
    encrypt: echostr,
  });
  return decrypted.message;
}

export function decryptWeComIncoming({
  token,
  encodingAesKey,
  receiveId,
  msgSignature,
  timestamp,
  nonce,
  bodyXml,
}) {
  const envelope = parseWeComEnvelope(bodyXml);
  const decrypted = decryptWeComPayload({
    token,
    encodingAesKey,
    receiveId,
    msgSignature,
    timestamp,
    nonce,
    encrypt: envelope.Encrypt,
  });
  return {
    envelope,
    plaintextXml: decrypted.message,
    payload: parseWeComPayloadXml(decrypted.message),
  };
}

export function decryptWeComPayload({
  token,
  encodingAesKey,
  receiveId,
  msgSignature,
  timestamp,
  nonce,
  encrypt,
}) {
  const actualSignature = computeWeComSignature({
    token,
    timestamp,
    nonce,
    encrypt,
  });

  if (msgSignature && actualSignature !== msgSignature) {
    throw new Error('Invalid WeCom message signature');
  }

  const key = decodeEncodingAesKey(encodingAesKey);
  const iv = key.subarray(0, 16);
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  decipher.setAutoPadding(false);

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encrypt, 'base64')),
    decipher.final(),
  ]);
  const unpadded = pkcs7Unpad(decrypted);

  const randomBytes = unpadded.subarray(0, 16);
  void randomBytes;
  const msgLength = unpadded.readUInt32BE(16);
  const message = unpadded.subarray(20, 20 + msgLength).toString('utf8');
  const actualReceiveId = unpadded.subarray(20 + msgLength).toString('utf8');

  if (receiveId && actualReceiveId !== receiveId) {
    throw new Error(`Invalid WeCom receiveId: expected ${receiveId}, got ${actualReceiveId}`);
  }

  return {
    message,
    receiveId: actualReceiveId,
  };
}

export function encryptWeComReply({
  token,
  encodingAesKey,
  receiveId,
  replyXml,
  timestamp = Math.floor(Date.now() / 1000).toString(),
  nonce = randomNonce(),
}) {
  const key = decodeEncodingAesKey(encodingAesKey);
  const iv = key.subarray(0, 16);
  const random16 = crypto.randomBytes(16);
  const msgBuffer = Buffer.from(replyXml, 'utf8');
  const receiveIdBuffer = Buffer.from(receiveId ?? '', 'utf8');
  const msgLengthBuffer = Buffer.alloc(4);
  msgLengthBuffer.writeUInt32BE(msgBuffer.length, 0);
  const raw = Buffer.concat([random16, msgLengthBuffer, msgBuffer, receiveIdBuffer]);
  const padded = pkcs7Pad(raw, 32);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  cipher.setAutoPadding(false);
  const encrypted = Buffer.concat([cipher.update(padded), cipher.final()]).toString('base64');
  const msgSignature = computeWeComSignature({
    token,
    timestamp,
    nonce,
    encrypt: encrypted,
  });
  return {
    xml: buildEncryptedResponseXml({ encrypted, msgSignature, timestamp, nonce }),
    encrypted,
    msgSignature,
    timestamp,
    nonce,
  };
}

export function computeWeComSignature({ token, timestamp, nonce, encrypt }) {
  return crypto
    .createHash('sha1')
    .update([token, timestamp, nonce, encrypt].map(String).sort().join(''))
    .digest('hex');
}

export function parseWeComEnvelope(xml) {
  return {
    ToUserName: extractXmlText(xml, 'ToUserName'),
    AgentID: extractXmlText(xml, 'AgentID'),
    Encrypt: extractXmlText(xml, 'Encrypt'),
  };
}

export function parseWeComPayloadXml(xml) {
  return {
    ToUserName: extractXmlText(xml, 'ToUserName'),
    FromUserName: extractXmlText(xml, 'FromUserName'),
    CreateTime: extractXmlText(xml, 'CreateTime'),
    MsgType: extractXmlText(xml, 'MsgType'),
    Content: extractXmlText(xml, 'Content'),
    MsgId: extractXmlText(xml, 'MsgId'),
    AgentID: extractXmlText(xml, 'AgentID'),
    Event: extractXmlText(xml, 'Event'),
    EventKey: extractXmlText(xml, 'EventKey'),
  };
}

export function buildEncryptedResponseXml({ encrypted, msgSignature, timestamp, nonce }) {
  return [
    '<xml>',
    `  <Encrypt><![CDATA[${encrypted}]]></Encrypt>`,
    `  <MsgSignature><![CDATA[${msgSignature}]]></MsgSignature>`,
    `  <TimeStamp>${timestamp}</TimeStamp>`,
    `  <Nonce><![CDATA[${nonce}]]></Nonce>`,
    '</xml>',
  ].join('\n');
}

export function decodeEncodingAesKey(encodingAesKey) {
  return Buffer.from(`${encodingAesKey}=`, 'base64');
}

export function pkcs7Pad(buffer, blockSize) {
  const remainder = buffer.length % blockSize;
  const padLength = remainder === 0 ? blockSize : blockSize - remainder;
  const pad = Buffer.alloc(padLength, padLength);
  return Buffer.concat([buffer, pad]);
}

export function pkcs7Unpad(buffer) {
  if (!buffer.length) {
    return buffer;
  }
  const padLength = buffer[buffer.length - 1];
  if (padLength <= 0 || padLength > buffer.length) {
    throw new Error('Invalid PKCS7 padding');
  }
  return buffer.subarray(0, buffer.length - padLength);
}

function extractXmlText(xml, tagName) {
  const cdataPattern = new RegExp(`<${tagName}><!\\[CDATA\\[(.*?)\\]\\]></${tagName}>`, 's');
  const plainPattern = new RegExp(`<${tagName}>(.*?)</${tagName}>`, 's');
  const cdataMatch = String(xml ?? '').match(cdataPattern);
  if (cdataMatch) {
    return cdataMatch[1];
  }
  const plainMatch = String(xml ?? '').match(plainPattern);
  return plainMatch ? plainMatch[1] : '';
}

function randomNonce() {
  return crypto.randomBytes(8).toString('hex');
}
