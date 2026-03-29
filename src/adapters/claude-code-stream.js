export function parseClaudeCodeStreamLine(line) {
  const trimmed = String(line ?? '').trim();
  if (!trimmed.startsWith('{')) {
    return null;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

export function summarizeClaudeCodeMessage(message, maxLength = 160) {
  const text = normalizeText(message);
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength - 1)}…`;
}

function normalizeText(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}
