import http from 'node:http';
import { createRuntime } from './runtime/bootstrap.js';
import { normalizeCodexEvent } from './adapters/codex.js';
import { decryptWeComIncoming, verifyWeComUrl } from './adapters/wecom-callback.js';

const DEFAULT_PATHS = {
  appHome: '/wecom/home',
  desktopHome: '/wecom/desktop',
  settings: '/wecom/settings',
  installComplete: '/wecom/install-complete',
  dataCallback: '/wecom/callback/data',
  commandCallback: '/wecom/callback/command',
  legacyCallback: '/webhooks/wecom/callback',
};

export async function createIm2TaskServer({
  runtime = null,
  wecomCallback = null,
  wecomCallbacks = [],
  wecomPages = null,
  port = Number(process.env.PORT ?? 3456),
  host = process.env.HOST ?? '127.0.0.1',
} = {}) {
  const resolvedRuntime = runtime ?? await createRuntime(process.env);
  const callbackRoutes = normalizeWeComCallbacks(wecomCallback, wecomCallbacks);
  const callbackRouteMap = new Map(callbackRoutes.map((route) => [route.path, route]));
  const pages = normalizeWeComPages(wecomPages);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${host}:${port}`);

      if (req.method === 'GET' && url.pathname === '/health') {
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'GET' && url.pathname === '/tasks') {
        return sendJson(res, 200, { tasks: await resolvedRuntime.store.listTasks() });
      }

      if (req.method === 'POST' && url.pathname === '/events/codex') {
        const body = await readJson(req);
        const result = await resolvedRuntime.orchestrator.recordAgentEvent(normalizeCodexEvent(body));
        return sendJson(res, 200, result);
      }

      if (req.method === 'POST' && url.pathname === '/webhooks/wecom/reply') {
        const body = await readJson(req);
        const result = await resolvedRuntime.orchestrator.handleOperatorReply(body);
        return sendJson(res, 200, result);
      }

      if (pages && req.method === 'GET') {
        const page = findWeComPageByPath(pages, url.pathname);
        if (page) {
          return sendHtml(res, 200, renderWeComPage(page));
        }
      }

      const callbackRoute = callbackRouteMap.get(url.pathname);
      if (callbackRoute) {
        return await handleWeComCallback({
          req,
          res,
          url,
          callbackRoute,
          runtime: resolvedRuntime,
        });
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (error) {
      sendJson(res, 500, {
        error: error.message,
      });
    }
  });

  return {
    server,
    runtime: resolvedRuntime,
    port,
    host,
    callbackRoutes,
    pages,
  };
}

export async function startIm2TaskServer(options = {}) {
  const { server, runtime, port, host } = await createIm2TaskServer(options);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', () => {
      server.off('error', reject);
      resolve();
    });
    server.listen(port, host);
  });
  process.stdout.write(`im2task listening on http://${host}:${port}\n`);
  return { server, runtime, port, host };
}

const isMainModule = process.argv[1] && process.argv[1].endsWith('src/server.js');
if (isMainModule) {
  try {
    await startIm2TaskServer();
  } catch (error) {
    process.stderr.write(`Failed to start im2task server: ${error.message}\n`);
    process.exit(1);
  }
}

async function handleWeComCallback({ req, res, url, callbackRoute, runtime }) {
  const callbackInfo = callbackRoute;
  if (req.method === 'GET') {
    const echostr = url.searchParams.get('echostr') ?? '';
    if (!echostr) {
      process.stderr.write(`WeCom callback GET missing echostr at ${callbackRoute.path}\n`);
      return sendText(res, 200, '');
    }
    try {
      const reply = verifyWeComUrl({
        token: callbackInfo.token,
        encodingAesKey: callbackInfo.encodingAesKey,
        receiveId: callbackInfo.receiveId,
        msgSignature: url.searchParams.get('msg_signature') ?? '',
        timestamp: url.searchParams.get('timestamp') ?? '',
        nonce: url.searchParams.get('nonce') ?? '',
        echostr,
      });
      return sendText(res, 200, reply);
    } catch (error) {
      process.stderr.write(`WeCom callback GET verification failed at ${callbackRoute.path}: ${error.message}\n`);
      return sendText(res, 200, '');
    }
  }

  if (req.method === 'POST') {
    if (!callbackInfo) {
      return sendJson(res, 400, { error: 'Missing callback configuration' });
    }
    const bodyXml = await readText(req);
    const decrypted = decryptWeComIncoming({
      token: callbackInfo.token,
      encodingAesKey: callbackInfo.encodingAesKey,
      receiveId: callbackInfo.receiveId,
      msgSignature: url.searchParams.get('msg_signature') ?? '',
      timestamp: url.searchParams.get('timestamp') ?? '',
      nonce: url.searchParams.get('nonce') ?? '',
      bodyXml,
    });

    const payload = decrypted.payload;
    const commandText = extractCommandTextFromPayload(payload);
    const userId = payload.FromUserName || callbackInfo.defaultUserId || null;

    if (commandText) {
      try {
        await runtime.orchestrator.handleOperatorReply({
          userId,
          content: commandText,
          rawPayload: {
            ...payload,
            callbackKind: callbackInfo.kind,
            callbackPath: callbackRoute.path,
          },
        });
      } catch (error) {
        process.stderr.write(`WeCom callback handled with warning: ${error.message}\n`);
      }
    } else {
      await runtime.store.appendEvent({
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        taskId: null,
        eventId: null,
        eventType: 'wecom.callback',
        agentType: 'wecom',
        title: null,
        summary: `${callbackInfo.kind} callback received`,
        details: '',
        workspacePath: null,
        blockedReason: null,
        error: null,
        metadata: {
          callbackKind: callbackInfo.kind,
          callbackPath: callbackRoute.path,
          payload,
        },
        occurredAt: new Date().toISOString(),
        dedupKey: null,
      });
    }

    return sendText(res, 200, 'success');
  }

  return sendJson(res, 405, { error: 'Method not allowed' });
}

function normalizeWeComCallbacks(legacyCallback, callbacks) {
  const result = [];
  if (legacyCallback) {
    result.push({
      kind: legacyCallback.kind ?? 'data',
      path: legacyCallback.path ?? DEFAULT_PATHS.legacyCallback,
      token: legacyCallback.token,
      encodingAesKey: legacyCallback.encodingAesKey,
      receiveId: legacyCallback.receiveId ?? '',
      defaultUserId: legacyCallback.defaultUserId ?? null,
    });
  }

  for (const item of callbacks ?? []) {
    result.push({
      kind: item.kind ?? 'data',
      path: item.path,
      token: item.token,
      encodingAesKey: item.encodingAesKey,
      receiveId: item.receiveId ?? '',
      defaultUserId: item.defaultUserId ?? null,
    });
  }

  return result;
}

function normalizeWeComPages(wecomPages) {
  if (!wecomPages) {
    return null;
  }

  return {
    home: {
      path: wecomPages.home?.path ?? DEFAULT_PATHS.appHome,
      title: wecomPages.home?.title ?? 'WeCom app home',
      subtitle: wecomPages.home?.subtitle ?? 'AI task execution and reply control center',
      body: wecomPages.home?.body ?? 'This application receives AI task updates and operator replies.',
    },
    desktop: {
      path: wecomPages.desktop?.path ?? DEFAULT_PATHS.desktopHome,
      title: wecomPages.desktop?.title ?? 'Desktop home',
      subtitle: wecomPages.desktop?.subtitle ?? 'Agent workbench',
      body: wecomPages.desktop?.body ?? 'Use this page as the desktop independent homepage.',
    },
    settings: {
      path: wecomPages.settings?.path ?? DEFAULT_PATHS.settings,
      title: wecomPages.settings?.title ?? 'Business settings',
      subtitle: wecomPages.settings?.subtitle ?? 'Task execution console',
      body: wecomPages.settings?.body ?? 'Use this page as the business settings URL.',
    },
    installComplete: {
      path: wecomPages.installComplete?.path ?? DEFAULT_PATHS.installComplete,
      title: wecomPages.installComplete?.title ?? 'Installation complete',
      subtitle: wecomPages.installComplete?.subtitle ?? 'App installed successfully',
      body: wecomPages.installComplete?.body ?? 'You can close this page and return to WeCom.',
    },
  };
}

function findWeComPageByPath(pages, pathname) {
  return Object.values(pages).find((page) => page.path === pathname) ?? null;
}

function renderWeComPage(page) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(page.title)}</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #08111f;
      --panel: rgba(15, 23, 42, 0.88);
      --border: rgba(121, 236, 255, 0.16);
      --text: #e7f4ff;
      --muted: #93a7bf;
      --accent: #67e8f9;
    }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      background:
        radial-gradient(circle at 20% 20%, rgba(103, 232, 249, 0.14), transparent 28%),
        radial-gradient(circle at 80% 10%, rgba(251, 191, 36, 0.10), transparent 22%),
        linear-gradient(180deg, #07101d 0%, #0b1729 100%);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    }
    .card {
      width: min(640px, calc(100vw - 40px));
      border: 1px solid var(--border);
      border-radius: 24px;
      background: var(--panel);
      backdrop-filter: blur(16px);
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.38);
      padding: 36px;
    }
    .eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: var(--accent);
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.18em;
      margin-bottom: 14px;
    }
    h1 {
      margin: 0;
      font-size: 34px;
      line-height: 1.08;
    }
    p {
      margin: 14px 0 0;
      color: var(--muted);
      line-height: 1.7;
      font-size: 16px;
    }
    .meta {
      margin-top: 24px;
      display: grid;
      gap: 10px;
      font-size: 14px;
      color: #c9d7e7;
    }
    .chip {
      display: inline-flex;
      width: fit-content;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      border-radius: 999px;
      background: rgba(103, 232, 249, 0.10);
      border: 1px solid rgba(103, 232, 249, 0.14);
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="eyebrow">WeCom Control Plane</div>
    <h1>${escapeHtml(page.title)}</h1>
    <p>${escapeHtml(page.subtitle)}</p>
    <div class="meta">
      <div class="chip">${escapeHtml(page.body)}</div>
      <div>Route: ${escapeHtml(page.path)}</div>
    </div>
  </main>
</body>
</html>`;
}

function extractCommandTextFromPayload(payload) {
  const content = String(payload?.Content ?? '').trim();
  if (content) {
    return content;
  }

  const eventKey = String(payload?.EventKey ?? '').trim();
  if (eventKey) {
    return eventKey;
  }

  const event = String(payload?.Event ?? '').trim().toLowerCase();
  if (event === 'click' && eventKey) {
    return eventKey;
  }

  return '';
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8') || '{}';
  return JSON.parse(raw);
}

async function readText(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
  });
  res.end(`${body}\n`);
}

function sendHtml(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'content-type': 'text/html; charset=utf-8',
  });
  res.end(payload);
}

function sendText(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'content-type': 'text/plain; charset=utf-8',
  });
  res.end(`${payload ?? ''}`);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
