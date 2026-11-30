import { Plus, Trash2 } from 'lucide-react';
import type { TabProps } from './EditorTypes';
import React, { useEffect, useState } from 'react';
import { useTranslation } from '../../../i18n/useTranslation';
import type { ModelRule } from '../../../../interfaces/LynxModelerInterfaces';
import {
  ruleEvents,
  createRule,
  joinSqlCommands,
  splitSqlCommands,
} from '../../functions/TriggerEditing';
import {
  cardClass,
  accentLink,
  fieldLabel,
  iconButton,
  compactInput,
  segmentButton,
} from '../../components/FormStyles';

interface CommandsInputProps {
  commands: string[];
  placeholder: string;
  onChange: (commands: string[]) => void;
}

const CommandsInput: React.FC<CommandsInputProps> = ({ commands, placeholder, onChange }) => {
  const joined = joinSqlCommands(commands);
  const [draft, setDraft] = useState(joined);

  useEffect(() => setDraft(joined), [joined]);

  const commit = () => {
    const parsed = splitSqlCommands(draft);
    if (joinSqlCommands(parsed) !== joined) onChange(parsed);
    else setDraft(joined);
  };

  return (
    <textarea
      rows={4}
      value={draft}
      onBlur={commit}
      spellCheck={false}
      placeholder={placeholder}
      className={`${compactInput} !h-auto py-1.5 font-mono resize-y`}
      onChange={(event) => setDraft(event.target.value)}
    />
  );
};

const RulesTab: React.FC<TabProps> = ({ table, updateTable }) => {
  const { dictionary } = useTranslation();
  const editorTexts = dictionary.lynxmodeler.editor;
  const ruleTexts = editorTexts.rule;

  const updateRule = (rulePosition: number, field: keyof ModelRule, patch: Partial<ModelRule>) =>
    updateTable(
      (current) => ({
        ...current,
        rules: current.rules.map((rule, position) =>
          position === rulePosition ? { ...rule, ...patch } : rule
        ),
      }),
      `${table.id}:rule:${rulePosition}:${field}`
    );

  const addRule = () =>
    updateTable((current) => ({ ...current, rules: [...current.rules, createRule(current)] }));

  const removeRule = (rulePosition: number) =>
    updateTable((current) => ({
      ...current,
      rules: current.rules.filter((_rule, position) => position !== rulePosition),
    }));

  return (
    <div className="p-3 space-y-2">
      <p className="text-[11px] text-gray-400 dark:text-zinc-500">{ruleTexts.hint}</p>
      {table.rules.length === 0 && <p className="text-xs text-gray-400">{editorTexts.noItems}</p>}
      {table.rules.map((rule, rulePosition) => (
        <div key={rulePosition} className={cardClass}>
          <div className="grid grid-cols-[1fr_8rem_auto_auto] gap-2 items-center">
            <input
              value={rule.name}
              title={editorTexts.name}
              className={`${compactInput} font-mono`}
              onChange={(event) => updateRule(rulePosition, 'name', { name: event.target.value })}
            />
            <select
              value={rule.event}
              title={ruleTexts.event}
              className={compactInput}
              onChange={(event) =>
                updateRule(rulePosition, 'event', {
                  event: event.target.value as ModelRule['event'],
                })
              }
            >
              {ruleEvents.map((ruleEvent) => (
                <option key={ruleEvent} value={ruleEvent}>
                  ON {ruleEvent}
                </option>
              ))}
            </select>
            <div className="flex gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-white/5">
              <button
                title={ruleTexts.alsoHint}
                className={segmentButton(!rule.instead)}
                onClick={() => updateRule(rulePosition, 'instead', { instead: false })}
              >
                {ruleTexts.also}
              </button>
              <button
                title={ruleTexts.insteadHint}
                className={segmentButton(rule.instead)}
                onClick={() => updateRule(rulePosition, 'instead', { instead: true })}
              >
                {ruleTexts.instead}
              </button>
            </div>
            <button
              title={editorTexts.remove}
              className={`${iconButton} hover:!text-rose-500`}
              onClick={() => removeRule(rulePosition)}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div>
            <label className={fieldLabel}>{ruleTexts.condition}</label>
            <input
              value={rule.condition ?? ''}
              placeholder={ruleTexts.conditionPlaceholder}
              className={`${compactInput} font-mono`}
              onChange={(event) =>
                updateRule(rulePosition, 'condition', { condition: event.target.value })
              }
            />
          </div>

          <div>
            <label className={fieldLabel}>{ruleTexts.commands}</label>
            <CommandsInput
              commands={rule.commands}
              placeholder={ruleTexts.commandsPlaceholder}
              onChange={(commands) => updateRule(rulePosition, 'commands', { commands })}
            />
          </div>

          <div>
            <label className={fieldLabel}>{editorTexts.comment}</label>
            <input
              value={rule.comment ?? ''}
              className={compactInput}
              onChange={(event) =>
                updateRule(rulePosition, 'comment', { comment: event.target.value })
              }
            />
          </div>
        </div>
      ))}
      <button className={accentLink} onClick={addRule}>
        <Plus className="w-3.5 h-3.5" /> {ruleTexts.add}
      </button>
    </div>
  );
};

export default RulesTab;
