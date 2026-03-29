import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWeComCallbackUrl } from '../src/adapters/cloudflare-tunnel.js';

test('buildWeComCallbackUrl appends the callback path to the tunnel URL', () => {
  assert.equal(
    buildWeComCallbackUrl('https://abc.trycloudflare.com', '/webhooks/wecom/callback'),
    'https://abc.trycloudflare.com/webhooks/wecom/callback',
  );
});
