import RulesTab from '../editor/RulesTab';
import ColumnsTab from '../editor/ColumnsTab';
import IndexesTab from '../editor/IndexesTab';
import { Save, Table2, Trash2 } from 'lucide-react';
import type { WindowProps } from './WindowTypes';
import TriggersTab from '../editor/TriggersTab';
import RelationsTab from '../editor/RelationsTab';
import React, { useCallback, useEffect } from 'react';
import ConstraintsTab from '../editor/ConstraintsTab';
import { useLynxModelerStore } from '../../LynxModelerStore';
import { useTranslation } from '../../../i18n/useTranslation';
import { replaceTable, renameNewTable } from '../../functions/ModelEditing';
import { schemaNamesOf } from '../../functions/SchemaEditing';
import { useTableActions } from '../../hooks/useTableActions';
import { useWindowDraft } from '../../hooks/useWindowDraft';
import type { TabProps, TableChange } from '../editor/EditorTypes';
import { tableWindow } from '../../functions/EditorWindows';
import FloatingWindow from '../../../shared/components/windows/FloatingWindow';
import type { LynxDialect, TableWindowTab } from '../../../../interfaces/LynxModelerInterfaces';
import {
  tabButton,
  fieldLabel,
  inputField,
  dangerButton,
  primaryButton,
  secondaryButton,
} from '../../components/FormStyles';

const tabsByDialect: Record<LynxDialect, TableWindowTab[]> = {
  mysql: ['columns', 'relations', 'constraints', 'indexes', 'triggers'],
  oracle: ['columns', 'relations', 'constraints', 'indexes', 'triggers'],
  postgres: ['columns', 'relations', 'constraints', 'indexes', 'triggers', 'rules'],
};

const tabContent: Record<TableWindowTab, React.FC<TabProps>> = {
  rules: RulesTab,
  columns: ColumnsTab,
  indexes: IndexesTab,
  triggers: TriggersTab,
  relations: RelationsTab,
  constraints: ConstraintsTab,
};

const TableWindow: React.FC<WindowProps<'table'>> = ({ editorWindow, initialRect }) => {
  const { dictionary } = useTranslation();
  const editorTexts = dictionary.lynxmodeler.editor;
  const { deleteTable } = useTableActions();
  const liveModel = useLynxModelerStore((state) => state.model);
  const {
    draft: model,
    dirty,
    change,
    save,
    close,
  } = useWindowDraft(editorWindow.id, editorWindow.seed);
  const catalog =
    useLynxModelerStore((state) =>
      state.model ? state.typeCatalogs[state.model.dialect] : undefined
    ) ?? [];
  const { openWindow, closeWindow, focusWindow, selectTable } = useLynxModelerStore.getState();
  const { tableId, tab, id: windowId } = editorWindow;
  const table = model?.tables.find((candidate) => candidate.id === tableId) ?? null;
  const isNew = !liveModel?.tables.some((candidate) => candidate.id === tableId);

  useEffect(() => {
    if (model && !table) closeWindow(windowId);
  }, [model, table, closeWindow, windowId]);

  const updateTable: TableChange = useCallback(
    (mutator) =>
      change((current) => {
        const currentTable = current.tables.find((candidate) => candidate.id === tableId);
        return currentTable ? replaceTable(current, mutator(currentTable)) : current;
      }),
    [change, tableId]
  );

  const saveAndSelect = () => {
    save();
    selectTable(tableId);
  };

  if (!model || !table) return null;

  const tabs = tabsByDialect[model.dialect];
  const ActiveTab = tabContent[tabs.includes(tab) ? tab : 'columns'];
  const tabCounts: Record<TableWindowTab, number> = {
    rules: table.rules.length,
    triggers: table.triggers.length,
    columns: table.columns.length,
    indexes: table.indexes.length,
    relations: table.foreignKeys.length,
    constraints:
      table.uniques.length +
      table.checks.length +
      table.excludes.length +
      (table.primaryKey ? 1 : 0),
  };
  const schemaOptions = schemaNamesOf(model);
  const isPostgres = model.dialect === 'postgres';

  return (
    <FloatingWindow
      minWidth={640}
      minHeight={320}
      layer={editorWindow.layer}
      initialRect={initialRect}
      title={`${table.name || '—'}${dirty ? ' •' : ''}`}
      subtitle={isPostgres ? table.schema : undefined}
      icon={<Table2 className="w-4 h-4 text-indigo-500" />}
      onClose={close}
      onFocus={() => {
        focusWindow(windowId);
        if (!isNew) selectTable(tableId);
      }}
      footer={
        <>
          {!isNew && (
            <button className={dangerButton} onClick={() => deleteTable(table)}>
              <Trash2 className="w-3.5 h-3.5" /> {dictionary.lynxmodeler.workspace.deleteTable}
            </button>
          )}
          {dirty && (
            <span className="ml-auto text-[11px] text-amber-600 dark:text-amber-400">
              {isNew
                ? dictionary.lynxmodeler.draft.notCreated
                : dictionary.lynxmodeler.draft.unsaved}
            </span>
          )}
          <button className={`${secondaryButton} ${dirty ? '' : 'ml-auto'}`} onClick={close}>
            {dirty ? dictionary.lynxmodeler.draft.cancel : dictionary.app.common.close}
          </button>
          <button
            disabled={!dirty}
            onClick={saveAndSelect}
            className={`${primaryButton} !h-8 !px-3 !text-xs`}
          >
            <Save className="w-3.5 h-3.5" /> {dictionary.lynxmodeler.draft.save}
          </button>
        </>
      }
    >
      <div
        className={`grid gap-3 px-3 pt-3 ${isPostgres ? 'grid-cols-[1fr_10rem_2fr]' : 'grid-cols-[1fr_2fr]'}`}
      >
        <div>
          <label className={fieldLabel}>{editorTexts.name}</label>
          <input
            autoFocus
            value={table.name}
            className={`${inputField} font-mono`}
            onChange={(event) =>
              updateTable(
                (current) =>
                  isNew
                    ? renameNewTable(current, event.target.value)
                    : { ...current, name: event.target.value },
                `${table.id}:name`
              )
            }
          />
        </div>
        {isPostgres && (
          <div>
            <label className={fieldLabel}>{editorTexts.schema}</label>
            <select
              value={table.schema}
              className={`${inputField} font-mono`}
              onChange={(event) =>
                updateTable((current) => ({ ...current, schema: event.target.value }))
              }
            >
              {schemaOptions.map((schema) => (
                <option key={schema} value={schema}>
                  {schema}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className={fieldLabel}>{editorTexts.comment}</label>
          <input
            value={table.comment ?? ''}
            className={inputField}
            onChange={(event) =>
              updateTable(
                (current) => ({ ...current, comment: event.target.value }),
                `${table.id}:comment`
              )
            }
          />
        </div>
      </div>
      <div className="flex items-center gap-1 px-3 mt-2 border-b border-gray-200 dark:border-white/5">
        {tabs.map((tabName) => (
          <button
            key={tabName}
            className={tabButton(tab === tabName)}
            onClick={() => openWindow(tableWindow(tableId, tabName))}
          >
            {editorTexts.tabs[tabName]}
            <span className="px-1.5 rounded-full bg-gray-100 dark:bg-white/5 text-[10px] text-gray-500 dark:text-zinc-400">
              {tabCounts[tabName]}
            </span>
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0 overflow-auto">
        <ActiveTab
          model={model}
          table={table}
          catalog={catalog}
          change={change}
          updateTable={updateTable}
        />
      </div>
    </FloatingWindow>
  );
};

export default TableWindow;
