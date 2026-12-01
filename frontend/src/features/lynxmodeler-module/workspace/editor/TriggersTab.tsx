import React from 'react';
import ListInput from './ListInput';
import ColumnPicker from './ColumnPicker';
import { Plus, Trash2 } from 'lucide-react';
import type { TabProps } from './EditorTypes';
import { useTranslation } from '../../../i18n/useTranslation';
import type { ModelTrigger } from '../../../../interfaces/LynxModelerInterfaces';
import PostgresTriggerOptions from './PostgresTriggerOptions';
import {
  createTrigger,
  triggerEventsOf,
  functionSuggestions,
  triggerTimingsOf,
  toggleTriggerEvent,
  triggerForEachOptions,
} from '../../functions/TriggerEditing';
import {
  cardClass,
  accentLink,
  fieldLabel,
  iconButton,
  toggleChip,
  compactInput,
  segmentButton,
} from '../../components/FormStyles';

const TriggersTab: React.FC<TabProps> = ({ model, table, updateTable }) => {
  const { dictionary } = useTranslation();
  const editorTexts = dictionary.lynxmodeler.editor;
  const triggerTexts = editorTexts.trigger;
  const isMysql = model.dialect === 'mysql';
  const isPostgres = model.dialect === 'postgres';
  const tableColumns = table.columns.map((column) => column.name);
  const availableEvents = triggerEventsOf(model.dialect);
  const functionListId = `lynx-trigger-functions-${table.id}`;
  const dialectHints = {
    mysql: triggerTexts.mysqlHint,
    oracle: triggerTexts.oracleHint,
    postgres: triggerTexts.postgresHint,
  };

  const updateTrigger = (
    triggerPosition: number,
    field: keyof ModelTrigger,
    patch: Partial<ModelTrigger>
  ) =>
    updateTable(
      (current) => ({
        ...current,
        triggers: current.triggers.map((trigger, position) =>
          position === triggerPosition ? { ...trigger, ...patch } : trigger
        ),
      }),
      `${table.id}:trg:${triggerPosition}:${field}`
    );

  const addTrigger = () =>
    updateTable((current) => ({
      ...current,
      triggers: [...current.triggers, createTrigger(model, current)],
    }));

  const removeTrigger = (triggerPosition: number) =>
    updateTable((current) => ({
      ...current,
      triggers: current.triggers.filter((_trigger, position) => position !== triggerPosition),
    }));

  return (
    <div className="p-3 space-y-2">
      <datalist id={functionListId}>
        {functionSuggestions(model).map((functionName) => (
          <option key={functionName} value={functionName} />
        ))}
      </datalist>
      <p className="text-[11px] text-gray-400 dark:text-zinc-500">{dialectHints[model.dialect]}</p>
      {table.triggers.length === 0 && (
        <p className="text-xs text-gray-400">{editorTexts.noItems}</p>
      )}
      {table.triggers.map((trigger, triggerPosition) => (
        <div key={triggerPosition} className={cardClass}>
          <div
            className={`grid gap-2 items-center ${isMysql ? 'grid-cols-[1fr_8rem_auto]' : 'grid-cols-[1fr_8rem_auto_auto]'}`}
          >
            <input
              value={trigger.name}
              title={editorTexts.name}
              className={`${compactInput} font-mono`}
              onChange={(event) =>
                updateTrigger(triggerPosition, 'name', { name: event.target.value })
              }
            />
            <select
              value={trigger.timing}
              title={triggerTexts.timing}
              className={compactInput}
              onChange={(event) =>
                updateTrigger(triggerPosition, 'timing', {
                  timing: event.target.value as ModelTrigger['timing'],
                })
              }
            >
              {triggerTimingsOf(trigger.timing).map((timing) => (
                <option key={timing} value={timing}>
                  {timing}
                </option>
              ))}
            </select>
            {!isMysql && (
              <div className="flex gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-white/5">
                {triggerForEachOptions.map((forEach) => (
                  <button
                    key={forEach}
                    title={triggerTexts.forEachHints[forEach]}
                    className={segmentButton(trigger.forEach === forEach)}
                    onClick={() => updateTrigger(triggerPosition, 'forEach', { forEach })}
                  >
                    {triggerTexts.forEach[forEach]}
                  </button>
                ))}
              </div>
            )}
            <button
              title={editorTexts.remove}
              className={`${iconButton} hover:!text-rose-500`}
              onClick={() => removeTrigger(triggerPosition)}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`${fieldLabel} !mb-0 mr-1`}>{triggerTexts.events}</span>
            {availableEvents.map((event) => (
              <button
                key={event}
                className={toggleChip(trigger.events.includes(event))}
                onClick={() =>
                  updateTrigger(triggerPosition, 'events', {
                    events: isMysql ? [event] : toggleTriggerEvent(trigger.events, event),
                  })
                }
              >
                {event}
              </button>
            ))}
          </div>

          {trigger.events.includes('UPDATE') && !isMysql && (
            <div>
              <span className={fieldLabel}>{triggerTexts.updateColumns}</span>
              <ColumnPicker
                columns={tableColumns}
                selected={trigger.columns}
                emptyText={editorTexts.noColumns}
                onChange={(columns) => updateTrigger(triggerPosition, 'columns', { columns })}
              />
            </div>
          )}

          {isPostgres && (
            <PostgresTriggerOptions
              model={model}
              table={table}
              trigger={trigger}
              onChange={(field, patch) => updateTrigger(triggerPosition, field, patch)}
            />
          )}

          {isPostgres ? (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={fieldLabel}>{triggerTexts.function}</label>
                <input
                  value={trigger.function ?? ''}
                  list={functionListId}
                  placeholder={triggerTexts.functionPlaceholder}
                  className={`${compactInput} font-mono`}
                  onChange={(event) =>
                    updateTrigger(triggerPosition, 'function', { function: event.target.value })
                  }
                />
              </div>
              <div>
                <label className={fieldLabel}>{triggerTexts.arguments}</label>
                <ListInput
                  values={trigger.arguments}
                  placeholder={triggerTexts.argumentsPlaceholder}
                  onChange={(values) =>
                    updateTrigger(triggerPosition, 'arguments', { arguments: values })
                  }
                />
              </div>
            </div>
          ) : (
            <div>
              <label className={fieldLabel}>{triggerTexts.body}</label>
              <textarea
                rows={5}
                spellCheck={false}
                value={trigger.body ?? ''}
                className={`${compactInput} !h-auto py-1.5 font-mono resize-y`}
                onChange={(event) =>
                  updateTrigger(triggerPosition, 'body', { body: event.target.value })
                }
              />
            </div>
          )}

          {!isMysql && (
            <div className={`grid gap-2 ${isPostgres ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <div>
                <label className={fieldLabel}>{triggerTexts.condition}</label>
                <input
                  value={trigger.condition ?? ''}
                  disabled={trigger.forEach === 'STATEMENT'}
                  placeholder={triggerTexts.conditionPlaceholder}
                  className={`${compactInput} font-mono disabled:opacity-50`}
                  onChange={(event) =>
                    updateTrigger(triggerPosition, 'condition', { condition: event.target.value })
                  }
                />
              </div>
              {isPostgres && (
                <div>
                  <label className={fieldLabel}>{editorTexts.comment}</label>
                  <input
                    value={trigger.comment ?? ''}
                    className={compactInput}
                    onChange={(event) =>
                      updateTrigger(triggerPosition, 'comment', { comment: event.target.value })
                    }
                  />
                </div>
              )}
            </div>
          )}
        </div>
      ))}
      <button className={accentLink} onClick={addTrigger}>
        <Plus className="w-3.5 h-3.5" /> {triggerTexts.add}
      </button>
    </div>
  );
};

export default TriggersTab;
