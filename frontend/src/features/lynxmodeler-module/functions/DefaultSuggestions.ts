import { typeMatches } from './TypeEditing';
import type {
  LynxModel,
  ModelColumn,
  LynxDialect,
  DataTypeOption,
} from '../../../interfaces/LynxModelerInterfaces';

type ValueKind = 'date' | 'json' | 'text' | 'uuid' | 'other' | 'boolean' | 'numeric' | 'datetime';

const kindPatterns: [ValueKind, RegExp][] = [
  ['uuid', /^uuid$/],
  ['json', /^jsonb?$/],
  ['boolean', /^bool/],
  ['date', /^date$/],
  ['datetime', /^(timestamp|datetime|timetz|time|year)/],
  [
    'numeric',
    /^((tiny|small|medium|big)?int(eger)?\d?|(small|big)?serial|numeric|decimal|real|double|float|money|number|binary_(float|double))\b/,
  ],
  ['text', /char|text|clob|^string$/],
];

const suggestionsByKind: Record<LynxDialect, Partial<Record<ValueKind, string[]>>> = {
  postgres: {
    text: ["''"],
    date: ['CURRENT_DATE', 'now()'],
    uuid: ['gen_random_uuid()'],
    json: ["'{}'::jsonb", "'[]'::jsonb"],
    boolean: ['true', 'false'],
    numeric: ['0', '1'],
    datetime: ['now()', 'CURRENT_TIMESTAMP', 'CURRENT_DATE', 'CURRENT_TIME'],
  },
  mysql: {
    text: ["''"],
    date: ['(CURRENT_DATE)'],
    uuid: ['(UUID())'],
    json: ["('{}')", '(JSON_ARRAY())', '(JSON_OBJECT())'],
    boolean: ['TRUE', 'FALSE'],
    numeric: ['0', '1'],
    datetime: ['CURRENT_TIMESTAMP', 'CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
  },
  oracle: {
    text: ["''"],
    date: ['SYSDATE', 'CURRENT_DATE'],
    uuid: ['SYS_GUID()'],
    json: ["'{}'"],
    boolean: ['TRUE', 'FALSE', '1', '0'],
    numeric: ['0', '1'],
    datetime: ['SYSTIMESTAMP', 'CURRENT_TIMESTAMP', 'SYSDATE'],
  },
};

const quoteLiteral = (value: string) => `'${value.replace(/'/g, "''")}'`;

const valueKindOf = (dataType: string, catalog: DataTypeOption[]): ValueKind => {
  const normalized = dataType.trim().toLowerCase();
  const pattern = kindPatterns.find(([, expression]) => expression.test(normalized));
  if (pattern) return pattern[0];
  const category = catalog.find((option) => option.name.toLowerCase() === normalized)?.category;
  if (category === 'document') return 'json';
  if (category === 'numeric' || category === 'boolean' || category === 'text') return category;
  return category === 'datetime' ? 'datetime' : 'other';
};

const sequenceSuggestions = (model: LynxModel) =>
  model.sequences.map((sequence) => {
    const name = sequence.schema ? `${sequence.schema}.${sequence.name}` : sequence.name;
    return model.dialect === 'oracle' ? `${name}.NEXTVAL` : `nextval('${name}')`;
  });

export const defaultListId = (columnId: string) => `lynx-defaults-${columnId}`;

export const defaultSuggestions = (
  model: LynxModel,
  column: Pick<ModelColumn, 'dataType'>,
  catalog: DataTypeOption[]
): string[] => {
  const userType = model.types.find((candidate) => typeMatches(column.dataType, candidate));
  if (userType?.kind === 'enum') return [...userType.values.map(quoteLiteral), 'NULL'];
  const baseType = userType?.kind === 'domain' ? (userType.baseType ?? '') : column.dataType;
  const kind = valueKindOf(baseType, catalog);
  const suggestions = [...(suggestionsByKind[model.dialect][kind] ?? [])];
  if (kind === 'numeric' && model.dialect !== 'mysql')
    suggestions.push(...sequenceSuggestions(model));
  return [...new Set([...suggestions, 'NULL'])];
};
