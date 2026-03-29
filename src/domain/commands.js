export function parseOperatorCommand(input) {
  const text = normalizeText(input);
  if (!text) {
    return { commandType: 'unknown', rawText: input ?? '' };
  }

  if (matchesAny(text, ['continue', 'resume', '继续', '接着做', '继续执行'])) {
    return {
      commandType: 'continue',
      rawText: input,
    };
  }

  if (matchesAny(text, ['pause', 'stop', '暂停', '先停下', '先别做'])) {
    return {
      commandType: 'pause',
      rawText: input,
    };
  }

  const redirectMatch = text.match(/^(redirect|rewrite|change|改成|改为|先做)\s*(.*)$/i);
  if (redirectMatch) {
    const instruction = redirectMatch[2]?.trim() ?? '';
    return {
      commandType: 'redirect',
      instruction,
      rawText: input,
    };
  }

  if (matchesAny(text, ['总结', 'summary', 'summarize', '概括一下'])) {
    return {
      commandType: 'summarize',
      rawText: input,
    };
  }

  return {
    commandType: 'unknown',
    rawText: input,
  };
}

function normalizeText(input) {
  return String(input ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

function matchesAny(text, keywords) {
  return keywords.some((keyword) => text === keyword || text.startsWith(`${keyword} `) || text.includes(keyword));
}
