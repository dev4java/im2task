import { spawn } from 'node:child_process';
import readline from 'node:readline';

const QUICK_TUNNEL_URL_REGEX = /(https:\/\/[^\s]+\.trycloudflare\.com[^\s]*)/i;

export async function startCloudflareQuickTunnel({
  port,
  host = '127.0.0.1',
  cloudflaredBinary = process.env.CLOUDFLARED_BINARY ?? 'cloudflared',
  extraArgs = [],
  onLog = null,
} = {}) {
  if (!port) {
    throw new Error('port is required');
  }

  const args = ['tunnel', '--url', `http://${host}:${port}`, '--no-autoupdate', ...extraArgs];
  const child = spawn(cloudflaredBinary, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let publicUrl = null;
  const ready = new Promise((resolve, reject) => {
    const handleLine = (line) => {
      const text = String(line ?? '').trim();
      if (onLog) {
        onLog(text);
      }
      const match = text.match(QUICK_TUNNEL_URL_REGEX);
      if (match && !publicUrl) {
        publicUrl = match[1];
        resolve({ publicUrl, child });
      }
    };

    const stdout = readline.createInterface({ input: child.stdout });
    const stderr = readline.createInterface({ input: child.stderr });

    stdout.on('line', handleLine);
    stderr.on('line', handleLine);

    child.once('error', (error) => {
      if (error.code === 'ENOENT') {
        reject(new Error(`cloudflared binary not found: ${cloudflaredBinary}`));
        return;
      }
      reject(error);
    });
    child.once('exit', (code) => {
      if (!publicUrl) {
        reject(new Error(`cloudflared exited before a public URL was detected (code ${code ?? 'unknown'})`));
      }
    });
  });

  const stop = async () => {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  };

  return {
    child,
    ready,
    stop,
  };
}

export function buildWeComCallbackUrl(publicUrl, routePath = '/webhooks/wecom/callback') {
  const normalizedPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return new URL(normalizedPath, publicUrl).toString();
}
