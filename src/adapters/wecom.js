import crypto from 'node:crypto';
import { formatAgentLabel } from '../domain/agents.js';

export function createWeComGateway({
  channel = 'auto',
  robotWebhookUrl = null,
  robotWebhookSecret = null,
  robotTimeoutMs = 10000,
  app = {},
  fetchImpl = globalThis.fetch,
} = {}) {
  const robot = robotWebhookUrl
    ? createWeComRobotNotifier({
        webhookUrl: robotWebhookUrl,
        secret: robotWebhookSecret,
        fetchImpl,
        timeoutMs: robotTimeoutMs,
      })
    : null;
  const appClient = createWeComAppClient({
    corpId: app.corpId ?? null,
    corpSecret: app.corpSecret ?? null,
    agentId: app.agentId ?? null,
    defaultUserId: app.defaultUserId ?? null,
    fetchImpl,
  });

  return {
    channel,
    hasRobot: Boolean(robot),
    hasApp: Boolean(appClient),
    async send(message, context = {}) {
      const recipientUserId = context.recipientUserId
        ?? context.task?.metadata?.ownerUserId
        ?? app.defaultUserId
        ?? null;

      const appAllowed = appClient && recipientUserId && (channel === 'app' || channel === 'auto');
      if (appAllowed) {
        try {
          return await appClient.send(message, {
            recipientUserId,
            context,
          });
        } catch (error) {
          if (channel === 'app' || !robot) {
            throw error;
          }
        }
      }

      if (robot) {
        return robot.send(message, context);
      }

      return {
        skipped: true,
        reason: 'no_available_wecom_channel',
        message,
        context,
      };
    },
  };
}

export function createWeComRobotNotifier({
  webhookUrl,
  secret = null,
  fetchImpl = globalThis.fetch,
  timeoutMs = 10000,
} = {}) {
  return {
    async send(message, context = {}) {
      if (!webhookUrl) {
        return { skipped: true, reason: 'missing_webhook_url', message, context };
      }

      const url = buildSignedWebhookUrl(webhookUrl, secret);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(new Error('WeCom webhook timed out')), timeoutMs);

      try {
        const response = await fetchImpl(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify(message),
          signal: controller.signal,
        });

        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload.errcode !== 0) {
          const error = new Error(payload.errmsg || `WeCom webhook failed with HTTP ${response.status}`);
          error.payload = payload;
          throw error;
        }

        return { ok: true, payload, channel: 'robot' };
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

export function createWeComAppClient({
  corpId = null,
  corpSecret = null,
  agentId = null,
  defaultUserId = null,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!corpId || !corpSecret || !agentId) {
    return null;
  }

  let cachedToken = null;
  let cachedTokenExpiresAt = 0;

  return {
    async send(message, context = {}) {
      const recipientUserId = context.recipientUserId ?? defaultUserId ?? null;
      if (!recipientUserId) {
        return {
          skipped: true,
          reason: 'missing_recipient_userid',
          message,
          context,
        };
      }

      const accessToken = await getAccessToken();
      const payload = buildAppTextPayload({
        agentId,
        recipientUserId,
        content: toPlainText(message),
      });

      const response = await fetchImpl(
        `https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${accessToken}`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify(payload),
        },
      );

      const json = await response.json().catch(() => ({}));
      if (!response.ok || json.errcode !== 0) {
        const error = new Error(json.errmsg || `WeCom app message failed with HTTP ${response.status}`);
        error.payload = json;
        throw error;
      }

      return {
        ok: true,
        payload: json,
        channel: 'app',
        recipientUserId,
      };
    },
  };

  async function getAccessToken() {
    const now = Date.now();
    if (cachedToken && now < cachedTokenExpiresAt) {
      return cachedToken;
    }

    const response = await fetchImpl(
      `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${encodeURIComponent(corpId)}&corpsecret=${encodeURIComponent(corpSecret)}`,
    );
    const json = await response.json();
    if (!response.ok || json.errcode !== 0) {
      throw new Error(json.errmsg || `WeCom token request failed with HTTP ${response.status}`);
    }

    cachedToken = json.access_token;
    cachedTokenExpiresAt = now + (Number(json.expires_in ?? 7200) - 60) * 1000;
    return cachedToken;
  }
}

export function buildSignedWebhookUrl(webhookUrl, secret = null, timestamp = Date.now()) {
  if (!secret) {
    return webhookUrl;
  }

  const url = new URL(webhookUrl);
  const ts = Math.floor(timestamp / 1000).toString();
  const signSource = `${ts}\n${secret}`;
  const sign = crypto
    .createHmac('sha256', secret)
    .update(signSource)
    .digest('base64');

  url.searchParams.set('timestamp', ts);
  url.searchParams.set('sign', sign);
  return url.toString();
}

export function formatWeComTaskMarkdown(task, event = null) {
  const lines = [
    `# ${formatAgentLabel(task.agentType)} Task Update`,
    `- Task: ${task.title}`,
    `- ID: ${task.id}`,
    `- Status: ${task.status}`,
  ];

  if (task.workspacePath) {
    lines.push(`- Workspace: ${task.workspacePath}`);
  }

  if (task.summary) {
    lines.push(`- Summary: ${task.summary}`);
  }

  if (task.currentInstruction) {
    lines.push(`- Instruction: ${task.currentInstruction}`);
  }

  if (event?.blockedReason) {
    lines.push(`- Blocked: ${event.blockedReason}`);
  }

  if (event?.error) {
    lines.push(`- Error: ${event.error}`);
  }

  return {
    msgtype: 'markdown',
    markdown: {
      content: lines.join('\n'),
    },
  };
}

export function formatWeComAckMarkdown(task, command) {
  const lines = [
    `# Command Accepted`,
    `- Task: ${task.title}`,
    `- ID: ${task.id}`,
    `- Command: ${command.commandType}`,
    `- Status: ${task.status}`,
  ];

  if (command.instruction) {
    lines.push(`- Instruction: ${command.instruction}`);
  }

  return {
    msgtype: 'markdown',
    markdown: {
      content: lines.join('\n'),
    },
  };
}

function buildAppTextPayload({ agentId, recipientUserId, content }) {
  return {
    touser: recipientUserId,
    msgtype: 'text',
    agentid: Number(agentId),
    text: {
      content,
    },
    safe: 0,
  };
}

function toPlainText(message) {
  if (typeof message === 'string') {
    return message;
  }

  if (message?.msgtype === 'markdown' && message.markdown?.content) {
    return message.markdown.content;
  }

  if (message?.msgtype === 'text' && message.text?.content) {
    return message.text.content;
  }

  if (message && typeof message === 'object') {
    return JSON.stringify(message);
  }

  return String(message ?? '');
}
