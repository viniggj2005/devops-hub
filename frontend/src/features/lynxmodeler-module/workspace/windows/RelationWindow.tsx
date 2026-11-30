import toast from 'react-hot-toast';
import type { WindowProps } from './WindowTypes';
import { GitMerge, ArrowLeftRight } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useLynxModelerStore } from '../../LynxModelerStore';
import { useTranslation } from '../../../i18n/useTranslation';
import { tableWindow } from '../../functions/EditorWindows';
import { deleteActions, updateActions } from '../editor/RelationsTab';
import { useDiscardConfirm } from '../../hooks/useWindowDraft';
import FloatingWindow from '../../../shared/components/windows/FloatingWindow';
import type { RelationKind } from '../../../../interfaces/LynxModelerInterfaces';
import {
  type RelationDraft,
  createRelation,
  defaultRelationName,
} from '../../functions/RelationEditing';
import {
  fieldLabel,
  inputField,
  primaryButton,
  sectionTitle,
  segmentButton,
  secondaryButton,
} from '../../components/FormStyles';

const relationKinds: RelationKind[] = ['oneToMany', 'oneToOne', 'manyToMany'];

const RelationWindow: React.FC<WindowProps<'relation'>> = ({ editorWindow, initialRect }) => {
  const { dictionary, formatMessage } = useTranslation();
  const relationTexts = dictionary.lynxmodeler.relation;
  const editorTexts = dictionary.lynxmodeler.editor;
  const model = useLynxModelerStore((state) => state.model);
  const { applyChange, openWindow, closeWindow, focusWindow, selectTable } =
    useLynxModelerStore.getState();
  const { sourceTableId, relationKind, targetTableId, id: windowId } = editorWindow;
  const tables = useMemo(() => model?.tables ?? [], [model]);
  const firstOtherTable = tables.find((table) => table.id !== sourceTableId) ?? tables[0];
  const [draft, setDraft] = useState<RelationDraft>(() => ({
    name: '',
    notNull: true,
    onUpdate: '',
    createIndex: true,
    sourceTableId,
    kind: relationKind,
    targetTableId: targetTableId ?? firstOtherTable?.id ?? sourceTableId,
    onDelete: relationKind === 'manyToMany' ? 'CASCADE' : '',
  }));

  useEffect(() => {
    setDraft((current) => ({
      ...current,
      name: '',
      sourceTableId,
      kind: relationKind,
      targetTableId: targetTableId ?? current.targetTableId,
      onDelete: relationKind === 'manyToMany' ? 'CASCADE' : current.onDelete,
    }));
  }, [sourceTableId, relationKind, targetTableId]);

  const [touched, setTouched] = useState(false);
  const confirmDiscard = useDiscardConfirm(windowId);
  const close = () => confirmDiscard(touched);

  const preview = useMemo(() => (model ? createRelation(model, draft) : null), [model, draft]);

  if (!model) return null;

  const isManyToMany = draft.kind === 'manyToMany';
  const actionLabel = (action: string) =>
    action
      ? (editorTexts.actions[action as keyof typeof editorTexts.actions] ?? action)
      : editorTexts.actions.none;
  const update = (patch: Partial<RelationDraft>) => {
    setTouched(true);
    setDraft((current) => ({ ...current, ...patch }));
  };
  const sourceLabel = isManyToMany
    ? relationTexts.firstTable
    : draft.kind === 'oneToOne'
      ? relationTexts.sourceOneToOne
      : relationTexts.sourceTable;
  const targetLabel = isManyToMany
    ? relationTexts.secondTable
    : draft.kind === 'oneToOne'
      ? relationTexts.targetOneToOne
      : relationTexts.targetTable;
  const target = tables.find((table) => table.id === draft.targetTableId);
  const targetWithoutKey = Boolean(target && !target.primaryKey?.columns.length);

  const create = () => {
    if (!preview) return;
    applyChange(() => preview.model);
    const createdName = preview.summary.createdTable ?? preview.summary.foreignKeys[0];
    toast.success(formatMessage(relationTexts.created, { name: createdName }));
    closeWindow(windowId);
    const focusTableId = preview.summary.createdTableId ?? draft.sourceTableId;
    selectTable(focusTableId);
    openWindow(tableWindow(focusTableId, 'relations'));
  };

  const tableSelect = (value: string, onChange: (tableId: string) => void) => (
    <select
      value={value}
      className={`${inputField} font-mono`}
      onChange={(event) => onChange(event.target.value)}
    >
      {tables.map((table) => (
        <option key={table.id} value={table.id}>
          {model.dialect === 'postgres' ? `${table.schema}.${table.name}` : table.name}
        </option>
      ))}
    </select>
  );

  return (
    <FloatingWindow
      minWidth={420}
      minHeight={360}
      layer={editorWindow.layer}
      initialRect={initialRect}
      title={relationTexts.title}
      icon={<GitMerge className="w-4 h-4 text-indigo-500" />}
      onClose={close}
      onFocus={() => focusWindow(windowId)}
      footer={
        <>
          <button className={`${secondaryButton} ml-auto`} onClick={close}>
            {relationTexts.cancel}
          </button>
          <button className={`${primaryButton} !h-8 !text-xs`} disabled={!preview} onClick={create}>
            {relationTexts.create}
          </button>
        </>
      }
    >
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
        {tables.length === 0 ? (
          <p className="text-sm text-gray-400">{relationTexts.needTables}</p>
        ) : (
          <>
            <div className="flex gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-white/5">
              {relationKinds.map((kind) => (
                <button
                  key={kind}
                  className={segmentButton(draft.kind === kind)}
                  onClick={() => update({ kind, name: '' })}
                >
                  {relationTexts.kinds[kind]}
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-500 dark:text-zinc-400">
              {relationTexts.kindHints[draft.kind]}
            </p>

            <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
              <div>
                <label className={fieldLabel}>{sourceLabel}</label>
                {tableSelect(draft.sourceTableId, (tableId) =>
                  update({ sourceTableId: tableId, name: '' })
                )}
              </div>
              <button
                title={relationTexts.swap}
                onClick={() =>
                  update({
                    sourceTableId: draft.targetTableId,
                    targetTableId: draft.sourceTableId,
                    name: '',
                  })
                }
                className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-500 hover:text-indigo-600 hover:bg-indigo-500/10"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
              <div>
                <label className={fieldLabel}>{targetLabel}</label>
                {tableSelect(draft.targetTableId, (tableId) =>
                  update({ targetTableId: tableId, name: '' })
                )}
              </div>
            </div>
            {targetWithoutKey && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                {relationTexts.noKey}
              </p>
            )}

            <div>
              <label className={fieldLabel}>
                {isManyToMany ? relationTexts.junctionName : relationTexts.foreignKeyName}
              </label>
              <input
                value={draft.name}
                placeholder={defaultRelationName(model, draft)}
                className={`${inputField} font-mono`}
                onChange={(event) => update({ name: event.target.value })}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={fieldLabel}>{editorTexts.onDelete}</label>
                <select
                  value={draft.onDelete}
                  className={inputField}
                  onChange={(event) => update({ onDelete: event.target.value })}
                >
                  {deleteActions[model.dialect].map((action) => (
                    <option key={action} value={action}>
                      {actionLabel(action)}
                    </option>
                  ))}
                </select>
              </div>
              {updateActions[model.dialect].length > 0 && (
                <div>
                  <label className={fieldLabel}>{editorTexts.onUpdate}</label>
                  <select
                    value={draft.onUpdate}
                    className={inputField}
                    onChange={(event) => update({ onUpdate: event.target.value })}
                  >
                    {updateActions[model.dialect].map((action) => (
                      <option key={action} value={action}>
                        {actionLabel(action)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {!isManyToMany && (
              <div className="space-y-1.5 text-xs text-gray-700 dark:text-zinc-300">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.notNull}
                    onChange={(event) => update({ notNull: event.target.checked })}
                    className="accent-indigo-600"
                  />
                  {relationTexts.required}
                </label>
                {draft.kind === 'oneToMany' && (
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={draft.createIndex}
                      onChange={(event) => update({ createIndex: event.target.checked })}
                      className="accent-indigo-600"
                    />
                    {relationTexts.createIndex}
                  </label>
                )}
              </div>
            )}

            {preview && (
              <div className="rounded-lg border border-indigo-500/20 bg-indigo-500/5 p-3 space-y-1">
                <h3 className={sectionTitle}>{relationTexts.preview}</h3>
                <ul className="text-xs font-mono text-gray-700 dark:text-zinc-300 space-y-0.5">
                  {preview.summary.createdTable && (
                    <li>
                      +{' '}
                      {formatMessage(relationTexts.previewTable, {
                        table: preview.summary.createdTable,
                      })}
                    </li>
                  )}
                  {preview.summary.createdColumns.map((column) => (
                    <li key={column}>+ {formatMessage(relationTexts.previewColumn, { column })}</li>
                  ))}
                  {preview.summary.foreignKeys.map((name) => (
                    <li key={name}>+ {formatMessage(relationTexts.previewForeignKey, { name })}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </FloatingWindow>
  );
};

export default RelationWindow;
