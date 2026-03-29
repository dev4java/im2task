import { createRuntime } from './runtime/bootstrap.js';
import { CodexRunner } from './runner/codex-runner.js';
import { ClaudeCodeRunner } from './runner/claude-code-runner.js';

const [command, ...rest] = process.argv.slice(2);

if (command === 'codex') {
  await runCodexCommand(rest);
} else if (command === 'claude') {
  await runClaudeCommand(rest);
} else {
  printUsage();
  process.exitCode = 1;
}

async function runCodexCommand(args) {
  const prompt = args.join(' ').trim();
  if (!prompt) {
    throw new Error('Missing Codex prompt');
  }

  const { orchestrator } = await createRuntime(process.env);

  const runner = new CodexRunner({
    orchestrator,
    cwd: process.env.TASK_WORKSPACE ?? process.cwd(),
  });

  const result = await runner.run(prompt);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

async function runClaudeCommand(args) {
  const prompt = args.join(' ').trim();
  if (!prompt) {
    throw new Error('Missing Claude Code prompt');
  }

  const { orchestrator } = await createRuntime(process.env);

  const runner = new ClaudeCodeRunner({
    orchestrator,
    cwd: process.env.TASK_WORKSPACE ?? process.cwd(),
  });

  const result = await runner.run(prompt);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

function printUsage() {
  process.stderr.write([
    'Usage:',
    '  npm run codex -- "your prompt"',
    '  npm run claude -- "your prompt"',
    '',
    'Environment:',
    '  WECOM_WEBHOOK_URL      WeCom robot webhook URL',
    '  WECOM_WEBHOOK_SECRET   Optional WeCom robot secret',
    '  TASK_STORE_PATH        Optional JSON store path',
    '  TASK_WORKSPACE         Optional agent workspace path',
    '  CLAUDE_CODE_BINARY     Optional Claude Code CLI path, defaults to `claude`',
    '  CLAUDE_CODE_ARGS       Optional JSON array or space-separated extra args',
  ].join('\n'));
}
