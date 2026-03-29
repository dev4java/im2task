import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FileTaskStore } from '../core/store.js';
import { TaskOrchestrator } from '../core/orchestrator.js';
import { createWeComGateway } from '../adapters/wecom.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function resolveDefaultStorePath() {
  return path.resolve(__dirname, '../../data/state.json');
}

export async function createRuntime(env = process.env) {
  const store = new FileTaskStore({
    filePath: env.TASK_STORE_PATH ?? resolveDefaultStorePath(),
  });
  await store.init();

  const notifier = createWeComGateway({
    channel: env.WECOM_CHANNEL ?? 'auto',
    robotWebhookUrl: env.WECOM_WEBHOOK_URL ?? null,
    robotWebhookSecret: env.WECOM_WEBHOOK_SECRET ?? null,
    app: {
      corpId: env.WECOM_CORP_ID ?? null,
      corpSecret: env.WECOM_CORP_SECRET ?? null,
      agentId: env.WECOM_AGENT_ID ?? null,
      defaultUserId: env.WECOM_RECIPIENT_USERID ?? env.WECOM_DEFAULT_USERID ?? null,
    },
  });

  const orchestrator = new TaskOrchestrator({
    store,
    notifier,
  });

  return {
    store,
    notifier,
    orchestrator,
  };
}
