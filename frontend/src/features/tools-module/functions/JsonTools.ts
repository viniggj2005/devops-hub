export type JsonIndentStyle = '2' | '4' | 'tab';

export type JsonOutputMode = 'format' | 'minify';

export type JsonErrorCode =
  | 'emptyInput'
  | 'expectedKey'
  | 'invalidValue'
  | 'expectedColon'
  | 'invalidNumber'
  | 'invalidEscape'
  | 'unexpectedEnd'
  | 'trailingContent'
  | 'controlCharacter'
  | 'unterminatedString'
  | 'expectedCommaOrEndOfArray'
  | 'expectedCommaOrEndOfObject';

export interface JsonSyntaxError {
  line: number;
  column: number;
  offset: number;
  code: JsonErrorCode;
}

interface JsonEntry {
  key: string;
  value: JsonNode;
}

export type JsonNode =
  | { kind: 'literal'; raw: string }
  | { kind: 'array'; items: JsonNode[] }
  | { kind: 'object'; entries: JsonEntry[] };

export interface JsonStats {
  depth: number;
  values: number;
}

export type JsonParseResult =
  | { valid: true; root: JsonNode; stats: JsonStats }
  | { valid: false; error: JsonSyntaxError };

export interface JsonOutputOptions {
  sortKeys: boolean;
  mode: JsonOutputMode;
  indent: JsonIndentStyle;
}

const byteOrderMark = '﻿';
const whitespaceCharacters = new Set([' ', '\t', '\n', '\r']);
const simpleEscapeCharacters = new Set(['"', '\\', '/', 'b', 'f', 'n', 'r', 't']);
const literalKeywords = ['true', 'false', 'null'];
const numberPattern = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const hexDigitPattern = /^[0-9a-fA-F]{4}$/;
const indentUnits: Record<JsonIndentStyle, string> = { '2': '  ', '4': '    ', tab: '\t' };

class JsonParseFailure extends Error {
  constructor(readonly code: JsonErrorCode, readonly offset: number) {
    super(code);
  }
}

class JsonParser {
  private position = 0;
  private maxDepth = 0;
  private valueCount = 0;

  constructor(private readonly source: string) {}

  parse(): { root: JsonNode; stats: JsonStats } {
    this.skipWhitespace();
    if (this.position >= this.source.length) throw new JsonParseFailure('emptyInput', 0);
    const root = this.parseValue(1);
    this.skipWhitespace();
    if (this.position < this.source.length) throw new JsonParseFailure('trailingContent', this.position);
    return { root, stats: { depth: this.maxDepth, values: this.valueCount } };
  }

  private skipWhitespace() {
    while (whitespaceCharacters.has(this.source[this.position])) this.position++;
  }

  private fail(code: JsonErrorCode): never {
    const endCode = this.position >= this.source.length ? 'unexpectedEnd' : code;
    throw new JsonParseFailure(endCode, Math.min(this.position, this.source.length));
  }

  private parseValue(depth: number): JsonNode {
    this.skipWhitespace();
    this.valueCount++;
    this.maxDepth = Math.max(this.maxDepth, depth);
    const character = this.source[this.position];
    if (character === '{') return this.parseObject(depth);
    if (character === '[') return this.parseArray(depth);
    if (character === '"') return { kind: 'literal', raw: this.parseString() };
    if (character === '-' || (character >= '0' && character <= '9')) return { kind: 'literal', raw: this.parseNumber() };
    const keyword = literalKeywords.find(candidate => this.source.startsWith(candidate, this.position));
    if (!keyword) this.fail('invalidValue');
    this.position += keyword.length;
    return { kind: 'literal', raw: keyword };
  }

  private parseObject(depth: number): JsonNode {
    const entries: JsonEntry[] = [];
    this.position++;
    this.skipWhitespace();
    if (this.source[this.position] === '}') {
      this.position++;
      return { kind: 'object', entries };
    }

    while (true) {
      this.skipWhitespace();
      if (this.source[this.position] !== '"') this.fail('expectedKey');
      const key = this.parseString();
      this.skipWhitespace();
      if (this.source[this.position] !== ':') this.fail('expectedColon');
      this.position++;
      entries.push({ key, value: this.parseValue(depth + 1) });
      this.skipWhitespace();
      const separator = this.source[this.position];
      this.position++;
      if (separator === '}') return { kind: 'object', entries };
      if (separator !== ',') {
        this.position--;
        this.fail('expectedCommaOrEndOfObject');
      }
    }
  }

  private parseArray(depth: number): JsonNode {
    const items: JsonNode[] = [];
    this.position++;
    this.skipWhitespace();
    if (this.source[this.position] === ']') {
      this.position++;
      return { kind: 'array', items };
    }

    while (true) {
      items.push(this.parseValue(depth + 1));
      this.skipWhitespace();
      const separator = this.source[this.position];
      this.position++;
      if (separator === ']') return { kind: 'array', items };
      if (separator !== ',') {
        this.position--;
        this.fail('expectedCommaOrEndOfArray');
      }
    }
  }

  private parseString(): string {
    const start = this.position;
    this.position++;

    while (this.position < this.source.length) {
      const character = this.source[this.position];
      if (character === '"') {
        this.position++;
        return this.source.slice(start, this.position);
      }
      if (character.charCodeAt(0) < 0x20) this.fail('controlCharacter');
      if (character === '\\') {
        const escaped = this.source[this.position + 1];
        if (escaped === 'u') {
          if (!hexDigitPattern.test(this.source.slice(this.position + 2, this.position + 6))) this.fail('invalidEscape');
          this.position += 6;
          continue;
        }
        if (!simpleEscapeCharacters.has(escaped)) this.fail('invalidEscape');
        this.position += 2;
        continue;
      }
      this.position++;
    }

    throw new JsonParseFailure('unterminatedString', start);
  }

  private parseNumber(): string {
    numberPattern.lastIndex = this.position;
    const match = numberPattern.exec(this.source);
    if (!match) this.fail('invalidNumber');
    this.position += match[0].length;
    const next = this.source[this.position];
    if (next !== undefined && /[0-9.eE+-]/.test(next)) this.fail('invalidNumber');
    return match[0];
  }
}

const offsetToLineColumn = (source: string, offset: number) => {
  const linesBefore = source.slice(0, offset).split('\n');
  return { line: linesBefore.length, column: linesBefore[linesBefore.length - 1].length + 1 };
};

export function parseJson(input: string): JsonParseResult {
  const source = input.startsWith(byteOrderMark) ? input.slice(1) : input;
  const offsetShift = input.length - source.length;
  try {
    const { root, stats } = new JsonParser(source).parse();
    return { valid: true, root, stats };
  } catch (failure) {
    if (!(failure instanceof JsonParseFailure)) throw failure;
    const offset = failure.offset + offsetShift;
    return { valid: false, error: { code: failure.code, offset, ...offsetToLineColumn(input, offset) } };
  }
}

const compareKeys = (first: JsonEntry, second: JsonEntry) => {
  const firstKey = JSON.parse(first.key) as string;
  const secondKey = JSON.parse(second.key) as string;
  return firstKey < secondKey ? -1 : firstKey > secondKey ? 1 : 0;
};

function serializeNode(node: JsonNode, options: JsonOutputOptions, currentIndent: string): string {
  if (node.kind === 'literal') return node.raw;

  const indentUnit = options.mode === 'minify' ? '' : indentUnits[options.indent];
  const childIndent = currentIndent + indentUnit;
  const lineBreak = options.mode === 'minify' ? '' : '\n';
  const keySeparator = options.mode === 'minify' ? ':' : ': ';

  if (node.kind === 'array') {
    if (node.items.length === 0) return '[]';
    const items = node.items.map(item => childIndent + serializeNode(item, options, childIndent));
    return `[${lineBreak}${items.join(`,${lineBreak}`)}${lineBreak}${currentIndent}]`;
  }

  if (node.entries.length === 0) return '{}';
  const entries = options.sortKeys ? [...node.entries].sort(compareKeys) : node.entries;
  const members = entries.map(entry =>
    `${childIndent}${entry.key}${keySeparator}${serializeNode(entry.value, options, childIndent)}`);
  return `{${lineBreak}${members.join(`,${lineBreak}`)}${lineBreak}${currentIndent}}`;
}

export const serializeJson = (root: JsonNode, options: JsonOutputOptions) => serializeNode(root, options, '');

export const byteSize = (text: string) => new TextEncoder().encode(text).length;

export const formatByteSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};
