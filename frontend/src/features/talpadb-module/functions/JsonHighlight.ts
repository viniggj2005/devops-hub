export type JsonTokenKind = 'key' | 'null' | 'plain' | 'string' | 'number' | 'boolean' | 'punctuation';

export interface JsonToken {
  text: string;
  kind: JsonTokenKind;
}

const JSON_TOKEN_PATTERN =
  /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false)\b|\b(null)\b|([{}[\],:])/g;

export const isJsonType = (dataType: string) => dataType === 'json' || dataType === 'jsonb';

export const prettyJson = (value: string) => {
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
};

export function tokenizeJson(text: string): JsonToken[] {
  const tokens: JsonToken[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(JSON_TOKEN_PATTERN)) {
    const matchIndex = match.index ?? 0;
    if (matchIndex > lastIndex) tokens.push({ kind: 'plain', text: text.slice(lastIndex, matchIndex) });
    const [fullMatch, quoted, colon, numeric, booleanLiteral, nullLiteral] = match;
    if (quoted !== undefined) {
      tokens.push({ kind: colon ? 'key' : 'string', text: quoted });
      if (colon) tokens.push({ kind: 'punctuation', text: colon });
    } else if (numeric !== undefined) {
      tokens.push({ kind: 'number', text: numeric });
    } else if (booleanLiteral !== undefined) {
      tokens.push({ kind: 'boolean', text: booleanLiteral });
    } else if (nullLiteral !== undefined) {
      tokens.push({ kind: 'null', text: nullLiteral });
    } else {
      tokens.push({ kind: 'punctuation', text: fullMatch });
    }
    lastIndex = matchIndex + fullMatch.length;
  }
  if (lastIndex < text.length) tokens.push({ kind: 'plain', text: text.slice(lastIndex) });
  return tokens;
}
