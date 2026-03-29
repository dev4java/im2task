import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { startIm2TaskServer } from '../server.js';
import { startCloudflareQuickTunnel, buildWeComCallbackUrl } from '../adapters/cloudflare-tunnel.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const generatedDir = path.resolve(__dirname, '../../.generated');
const generatedEnvPath = path.join(generatedDir, 'wecom-dev.env');

await main().catch((error) => {
  process.stderr.write(`Failed to start WeCom dev mode: ${error.message}\n`);
  process.exit(1);
});

async function main() {
  const generatedEnv = await readGeneratedEnv();
  const port = Number(process.env.PORT ?? 3456);
  const appName = process.env.WECOM_APP_NAME ?? '游骑兵';
  const callbackToken = process.env.WECOM_CALLBACK_TOKEN ?? generatedEnv.WECOM_CALLBACK_TOKEN ?? generateToken();
  const encodingAesKey = process.env.WECOM_CALLBACK_AES_KEY ?? generatedEnv.WECOM_CALLBACK_AES_KEY ?? generateEncodingAesKey();
  const providedPublicUrl = process.env.WECOM_CALLBACK_PUBLIC_URL?.trim() ?? '';
  const baseDomain = process.env.WECOM_BASE_DOMAIN?.trim() ?? '';
  const publicSubdomain = process.env.WECOM_PUBLIC_SUBDOMAIN?.trim() || 'wecom';

  if (providedPublicUrl && !providedPublicUrl.startsWith('https://')) {
    throw new Error('WECOM_CALLBACK_PUBLIC_URL must start with https://');
  }
  if (baseDomain && /https?:\/\//i.test(baseDomain)) {
    throw new Error('WECOM_BASE_DOMAIN must be a bare domain name, not a URL');
  }

  const routes = {
    home: '/wecom/home',
    desktop: '/wecom/desktop',
    settings: '/wecom/settings',
    installComplete: '/wecom/install-complete',
    dataCallback: process.env.WECOM_DATA_CALLBACK_PATH ?? '/wecom/callback/data',
    commandCallback: process.env.WECOM_COMMAND_CALLBACK_PATH ?? '/wecom/callback/command',
  };

  await fs.mkdir(generatedDir, { recursive: true });

  const { server } = await startIm2TaskServer({
    port,
    host: '127.0.0.1',
    wecomPages: {
      home: {
        path: routes.home,
        title: `${appName} 应用主页`,
        subtitle: 'AI task execution and reply control center',
        body: 'Open this page from WeCom as the application home page.',
      },
      desktop: {
        path: routes.desktop,
        title: `${appName} 桌面端主页`,
        subtitle: 'Agent workbench',
        body: 'Open this page from the desktop client as the independent homepage.',
      },
      settings: {
        path: routes.settings,
        title: `${appName} 业务设置`,
        subtitle: 'Task execution console',
        body: 'Open this page from the app settings entry.',
      },
      installComplete: {
        path: routes.installComplete,
        title: `${appName} 安装完成`,
        subtitle: 'App installed successfully',
        body: 'Use this page as the install completion landing page.',
      },
    },
    wecomCallbacks: [
      {
        kind: 'data',
        path: routes.dataCallback,
        token: callbackToken,
        encodingAesKey,
        receiveId: process.env.WECOM_CORP_ID ?? '',
      },
      {
        kind: 'command',
        path: routes.commandCallback,
        token: callbackToken,
        encodingAesKey,
        receiveId: process.env.WECOM_CORP_ID ?? '',
      },
    ],
  });

  let tunnel = null;
  let publicUrl = providedPublicUrl;
  const suggestedPublicUrl = baseDomain
    ? `https://${publicSubdomain}.${baseDomain}`
    : '';

  if (!publicUrl) {
    tunnel = await startCloudflareQuickTunnel({
      port,
      onLog: (line) => {
        if (line) {
          process.stdout.write(`${line}\n`);
        }
      },
    });

    ({ publicUrl } = await tunnel.ready);
  }

  const appHomeUrl = new URL(routes.home, publicUrl).toString();
  const desktopHomeUrl = new URL(routes.desktop, publicUrl).toString();
  const businessSettingsUrl = new URL(routes.settings, publicUrl).toString();
  const installCompleteUrl = new URL(routes.installComplete, publicUrl).toString();
  const dataCallbackUrl = buildWeComCallbackUrl(publicUrl, routes.dataCallback);
  const commandCallbackUrl = buildWeComCallbackUrl(publicUrl, routes.commandCallback);
  const installCompleteDomain = new URL(publicUrl).host;
  const callbackHost = new URL(publicUrl).host;
  const suggestedTunnelTarget = callbackHost.endsWith('.trycloudflare.com')
    ? callbackHost
    : '';

  await writeGeneratedEnv({
    callbackToken,
    encodingAesKey,
    publicUrl,
    baseDomain,
    publicSubdomain,
    suggestedPublicUrl,
    appHomeUrl,
    desktopHomeUrl,
    businessSettingsUrl,
    installCompleteUrl,
    installCompleteDomain,
    callbackHost,
    suggestedTunnelTarget,
    dataCallbackUrl,
    commandCallbackUrl,
    port,
    appName,
  });

  process.stdout.write(`\n${providedPublicUrl ? 'Using provided HTTPS callback URL' : 'Cloudflare Tunnel is ready'}\n`);
  process.stdout.write(`Public URL: ${publicUrl}\n`);
  if (suggestedPublicUrl) {
    process.stdout.write(`Suggested production URL: ${suggestedPublicUrl}\n`);
  }
  if (suggestedTunnelTarget) {
    process.stdout.write(`Tunnel target host: ${suggestedTunnelTarget}\n`);
  }
  process.stdout.write(`Application home URL: ${appHomeUrl}\n`);
  process.stdout.write(`Desktop home URL: ${desktopHomeUrl}\n`);
  process.stdout.write(`Business settings URL: ${businessSettingsUrl}\n`);
  process.stdout.write(`Install complete URL: ${installCompleteUrl}\n`);
  process.stdout.write(`Data callback URL: ${dataCallbackUrl}\n`);
  process.stdout.write(`Command callback URL: ${commandCallbackUrl}\n`);
  process.stdout.write(`Token: ${callbackToken}\n`);
  process.stdout.write(`EncodingAESKey: ${encodingAesKey}\n`);
  process.stdout.write(`Generated env: ${generatedEnvPath}\n`);
  process.stdout.write('\nSecurity notes:\n');
  process.stdout.write('- The tunnel URL is public while the process is running.\n');
  process.stdout.write('- Only expose the callback routes and pages you need; keep unrelated local services off the same port.\n');
  process.stdout.write('- Callback requests are verified with msg_signature and decrypted with EncodingAESKey before any command is accepted.\n');
  process.stdout.write('- Stop the tunnel when you are done testing.\n');

  const shutdown = async () => {
    if (tunnel) {
      await tunnel.stop();
    }
    await new Promise((resolve) => server.close(resolve));
  };

  process.on('SIGINT', async () => {
    await shutdown();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    await shutdown();
    process.exit(0);
  });
}

async function writeGeneratedEnv({
  callbackToken,
  encodingAesKey,
  publicUrl,
  baseDomain,
  publicSubdomain,
  suggestedPublicUrl,
  appHomeUrl,
  desktopHomeUrl,
  businessSettingsUrl,
  installCompleteUrl,
  installCompleteDomain,
  callbackHost,
  suggestedTunnelTarget,
  dataCallbackUrl,
  commandCallbackUrl,
  port,
  appName,
}) {
  const lines = [
    `WECOM_APP_NAME=${appName}`,
    `WECOM_CALLBACK_TOKEN=${callbackToken}`,
    `WECOM_CALLBACK_AES_KEY=${encodingAesKey}`,
    `WECOM_CALLBACK_PUBLIC_URL=${publicUrl}`,
    `WECOM_BASE_DOMAIN=${baseDomain}`,
    `WECOM_PUBLIC_SUBDOMAIN=${publicSubdomain}`,
    `WECOM_SUGGESTED_PUBLIC_URL=${suggestedPublicUrl}`,
    `WECOM_APP_HOME_URL=${appHomeUrl}`,
    `WECOM_DESKTOP_HOME_URL=${desktopHomeUrl}`,
    `WECOM_BUSINESS_SETTINGS_URL=${businessSettingsUrl}`,
    `WECOM_INSTALL_COMPLETE_URL=${installCompleteUrl}`,
    `WECOM_INSTALL_COMPLETE_DOMAIN=${installCompleteDomain}`,
    `WECOM_CALLBACK_HOST=${callbackHost}`,
    `WECOM_SUGGESTED_TUNNEL_TARGET=${suggestedTunnelTarget}`,
    `WECOM_DATA_CALLBACK_URL=${dataCallbackUrl}`,
    `WECOM_COMMAND_CALLBACK_URL=${commandCallbackUrl}`,
    `WECOM_DATA_CALLBACK_PATH=/wecom/callback/data`,
    `WECOM_COMMAND_CALLBACK_PATH=/wecom/callback/command`,
    `PORT=${port}`,
  ];

  await fs.writeFile(generatedEnvPath, `${lines.join('\n')}\n`, 'utf8');
}

async function readGeneratedEnv() {
  try {
    const raw = await fs.readFile(generatedEnvPath, 'utf8');
    const entries = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .filter((line) => !line.startsWith('#'))
      .map((line) => {
        const index = line.indexOf('=');
        if (index < 0) {
          return null;
        }
        return [line.slice(0, index), line.slice(index + 1)];
      })
      .filter(Boolean);
    return Object.fromEntries(entries);
  } catch {
    return {};
  }
}

function generateToken() {
  return crypto.randomBytes(16).toString('hex');
}

function generateEncodingAesKey() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from(crypto.randomBytes(43), (byte) => alphabet[byte % alphabet.length]).join('');
}
