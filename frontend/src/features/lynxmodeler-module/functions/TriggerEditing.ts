import { uniqueName } from './ModelEditing';
import type {
  RuleEvent,
  LynxModel,
  ModelRule,
  ModelTable,
  LynxDialect,
  TriggerEvent,
  ModelTrigger,
  TriggerTiming,
  TriggerForEach,
} from '../../../interfaces/LynxModelerInterfaces';

export const ruleEvents: RuleEvent[] = ['INSERT', 'UPDATE', 'DELETE'];

export const triggerForEachOptions: TriggerForEach[] = ['ROW', 'STATEMENT'];

const triggerEventOrder: TriggerEvent[] = ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'];

const bodyTemplates: Partial<Record<LynxDialect, string>> = {
  mysql: 'BEGIN\n\nEND',
  oracle: 'BEGIN\n  NULL;\nEND;',
};

export const triggerEventsOf = (dialect: LynxDialect): TriggerEvent[] =>
  dialect === 'postgres'
    ? triggerEventOrder
    : triggerEventOrder.filter((event) => event !== 'TRUNCATE');

export const triggerTimingsOf = (current: TriggerTiming): TriggerTiming[] =>
  current === 'INSTEAD OF' ? ['BEFORE', 'AFTER', 'INSTEAD OF'] : ['BEFORE', 'AFTER'];

export const toggleTriggerEvent = (events: TriggerEvent[], event: TriggerEvent): TriggerEvent[] => {
  const selected = events.includes(event)
    ? events.filter((candidate) => candidate !== event)
    : [...events, event];
  return triggerEventOrder.filter((candidate) => selected.includes(candidate));
};

export const createTrigger = (model: LynxModel, table: ModelTable): ModelTrigger => {
  const body = bodyTemplates[model.dialect];
  return {
    name: uniqueName(
      `${table.name}_trg`,
      model.tables.flatMap((candidate) => candidate.triggers.map((trigger) => trigger.name))
    ),
    timing: 'BEFORE',
    forEach: 'ROW',
    columns: [],
    arguments: [],
    events: model.dialect === 'mysql' ? ['INSERT'] : ['INSERT', 'UPDATE'],
    ...(body === undefined ? { function: '' } : { body }),
  };
};

export const createRule = (table: ModelTable): ModelRule => ({
  name: uniqueName(
    `${table.name}_rule`,
    table.rules.map((rule) => rule.name)
  ),
  event: 'INSERT',
  instead: false,
  commands: [],
});

export const splitSqlCommands = (script: string): string[] => {
  const commands: string[] = [];
  let current = '';
  let depth = 0;
  let quote = '';
  const flush = () => {
    const command = current.trim();
    if (command) commands.push(command);
    current = '';
  };
  for (const character of script) {
    if (quote) {
      if (character === quote) quote = '';
    } else if (character === "'" || character === '"') {
      quote = character;
    } else if (character === '(') {
      depth++;
    } else if (character === ')' && depth > 0) {
      depth--;
    } else if (character === ';' && depth === 0) {
      flush();
      continue;
    }
    current += character;
  }
  flush();
  return commands;
};

export const joinSqlCommands = (commands: string[]) =>
  commands.length ? `${commands.join(';\n')};` : '';

export const functionSuggestions = (model: LynxModel): string[] => {
  const preserved = model.preserved
    .filter((object) => object.kind === 'function')
    .map((object) => (object.schema ? `${object.schema}.${object.name}` : object.name));
  const used = model.tables.flatMap((table) =>
    table.triggers.map((trigger) => trigger.function ?? '').filter(Boolean)
  );
  return [...new Set([...preserved, ...used])].sort();
};
