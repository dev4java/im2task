const AGENT_LABELS = new Map([
  ['codex', 'Codex'],
  ['claude', 'Claude Code'],
  ['claude-code', 'Claude Code'],
  ['claude_code', 'Claude Code'],
  ['claude code', 'Claude Code'],
]);

export function formatAgentLabel(agentType) {
  const normalized = String(agentType ?? '').trim().toLowerCase();
  if (!normalized) {
    return 'AI Agent';
  }

  return AGENT_LABELS.get(normalized) ?? toTitleCase(normalized);
}

function toTitleCase(value) {
  return String(value)
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
