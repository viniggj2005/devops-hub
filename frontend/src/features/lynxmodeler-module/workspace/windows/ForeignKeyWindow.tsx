import toast from 'react-hot-toast';
import type { WindowProps } from './WindowTypes';
import ColumnPicker from '../editor/ColumnPicker';
import React, { useEffect, useState } from 'react';
import { ExternalLink, GitMerge } from 'lucide-react';
import { useLynxModelerStore } from '../../LynxModelerStore';
import { useTranslation } from '../../../i18n/useTranslation';
import { tableWindow } from '../../functions/EditorWindows';
import { removeForeignKey } from '../../functions/ModelEditing';
import DeferrableSelect from '../editor/DeferrableSelect';
import { deleteActions, updateActions } from '../editor/RelationsTab';
import {
  supportsMatch,
  supportsDeferrable,
  supportsConstraintComments,
} from '../../functions/ConstraintSupport';
import { useDiscardConfirm } from '../../hooks/useWindowDraft';
import FloatingWindow from '../../../shared/components/windows/FloatingWindow';
import type { ModelTable } from '../../../../interfaces/LynxModelerInterfaces';
import {
  type ForeignKeyDraft,
  foreignKeyDraftOf,
  applyForeignKeyDraft,
} from '../../functions/RelationEditing';
import {
  accentLink,
  fieldLabel,
  inputField,
  dangerButton,
  primaryButton,
  sectionTitle,
  secondaryButton,
} from '../../components/FormStyles';

const ForeignKeyWindow: React.FC<WindowProps<'foreignKey'>> = ({ editorWindow, initialRect }) => {
  const { dictionary, formatMessage } = useTranslation();
  const editorTexts = dictionary.lynxmodeler.editor;
  const relationTexts = dictionary.lynxmodeler.relation;
  const foreignKeyTexts = dictionary.lynxmodeler.foreignKey;
  const model = useLynxModelerStore((state) => state.model);
  const { applyChange, openWindow, closeWindow, focusWindow } = useLynxModelerStore.getState();
  const { tableId, foreignKeyName, id: windowId } = editorWindow;
  const table = model?.tables.find((candidate) => candidate.id === tableId);
  const foreignKey = table?.foreignKeys.find((candidate) => candidate.name === foreignKeyName);
  const [draft, setDraft] = useState<ForeignKeyDraft | null>(() =>
    table && foreignKey ? foreignKeyDraftOf(table, foreignKey) : null
  );

  useEffect(() => {
    if (!draft && table && foreignKey) setDraft(foreignKeyDraftOf(table, foreignKey));
  }, [draft, table, foreignKey]);

  const confirmDiscard = useDiscardConfirm(windowId);
  const closeNow = () => closeWindow(windowId);
  const changed = Boolean(
    draft &&
      table &&
      foreignKey &&
      JSON.stringify(draft) !== JSON.stringify(foreignKeyDraftOf(table, foreignKey))
  );
  const close = () => confirmDiscard(changed);

  if (!model) return null;

  const tableLabel = (candidate?: ModelTable) =>
    candidate
      ? model.dialect === 'postgres'
        ? `${candidate.schema}.${candidate.name}`
        : candidate.name
      : '—';

  const referenced = model.tables.find(
    (candidate) => candidate.id === draft?.foreignKey.referencedTableId
  );
  const actionLabel = (action: string) =>
    action
      ? (editorTexts.actions[action as keyof typeof editorTexts.actions] ?? action)
      : editorTexts.actions.none;
  const update = (patch: Partial<ForeignKeyDraft>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));
  const updateForeignKey = (patch: Partial<ForeignKeyDraft['foreignKey']>) =>
    setDraft((current) =>
      current ? { ...current, foreignKey: { ...current.foreignKey, ...patch } } : current
    );

  const trimmedName = draft?.foreignKey.name.trim() ?? '';
  const nameTaken = Boolean(
    table &&
      trimmedName !== foreignKeyName &&
      model.tables.some((candidate) =>
        candidate.foreignKeys.some((existing) => existing.name === trimmedName)
      )
  );
  const columnsMismatch =
    (draft?.foreignKey.columns.length ?? 0) !== (draft?.foreignKey.referencedColumns.length ?? 0);
  const canApply = Boolean(draft && trimmedName && !nameTaken && !columnsMismatch);

  const apply = () => {
    if (!draft || !canApply) return;
    const nextDraft = { ...draft, foreignKey: { ...draft.foreignKey, name: trimmedName } };
    applyChange((current) => applyForeignKeyDraft(current, tableId, foreignKeyName, nextDraft));
    toast.success(formatMessage(foreignKeyTexts.applied, { name: trimmedName }));
    closeNow();
  };

  const remove = () => {
    applyChange((current) => removeForeignKey(current, tableId, foreignKeyName));
    closeNow();
  };

  const tableRow = (label: string, target?: ModelTable) => (
    <div className="grid grid-cols-[140px_1fr] items-center gap-3">
      <span className="text-xs text-gray-500 dark:text-zinc-400">{label}</span>
      <div className="flex items-center gap-1 min-w-0">
        <span className="flex-1 truncate h-8 px-2.5 flex items-center rounded-lg bg-gray-100 dark:bg-white/5 font-mono text-xs italic text-emerald-700 dark:text-emerald-400">
          {tableLabel(target)}
        </span>
        {target && (
          <button
            title={editorTexts.openTable}
            className={accentLink}
            onClick={() => openWindow(tableWindow(target.id, 'relations'))}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <FloatingWindow
      minWidth={460}
      minHeight={360}
      layer={editorWindow.layer}
      initialRect={initialRect}
      title={foreignKeyTexts.title}
      subtitle={foreignKeyName}
      icon={<GitMerge className="w-4 h-4 text-indigo-500" />}
      onClose={close}
      onFocus={() => focusWindow(windowId)}
      footer={
        draft && (
          <>
            <button className={dangerButton} onClick={remove}>
              {foreignKeyTexts.delete}
            </button>
            <button className={`${secondaryButton} ml-auto`} onClick={close}>
              {foreignKeyTexts.cancel}
            </button>
            <button
              className={`${primaryButton} !h-8 !text-xs`}
              disabled={!canApply}
              onClick={apply}
            >
              {foreignKeyTexts.apply}
            </button>
          </>
        )
      }
    >
      {!draft || !table ? (
        <p className="p-4 text-sm text-gray-500 dark:text-zinc-400">{foreignKeyTexts.missing}</p>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          <div className="grid grid-cols-[1fr_auto] items-end gap-3">
            <div>
              <label className={fieldLabel}>{foreignKeyTexts.name}</label>
              <input
                autoFocus
                value={draft.foreignKey.name}
                className={`${inputField} font-mono ${nameTaken ? '!border-rose-500' : ''}`}
                onChange={(event) => updateForeignKey({ name: event.target.value })}
              />
            </div>
            <span className="h-8 flex items-center px-3 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-bold">
              {draft.unique ? relationTexts.kinds.oneToOne : relationTexts.kinds.oneToMany}
            </span>
          </div>
          {nameTaken && (
            <p className="-mt-2 text-[11px] text-rose-600 dark:text-rose-400">
              {foreignKeyTexts.nameTaken}
            </p>
          )}

          <div className="space-y-2">
            {tableRow(foreignKeyTexts.referenceTable, referenced)}
            {tableRow(foreignKeyTexts.receiverTable, table)}
          </div>

          <div className="space-y-1.5 text-xs text-gray-700 dark:text-zinc-300">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.required}
                className="accent-indigo-600"
                onChange={(event) => update({ required: event.target.checked })}
              />
              {formatMessage(foreignKeyTexts.required, { table: table.name })}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.unique}
                className="accent-indigo-600"
                onChange={(event) => update({ unique: event.target.checked })}
              />
              {foreignKeyTexts.unique}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.indexed}
                className="accent-indigo-600"
                onChange={(event) => update({ indexed: event.target.checked })}
              />
              {foreignKeyTexts.indexed}
            </label>
          </div>

          <section className="space-y-2">
            <h3 className={sectionTitle}>{foreignKeyTexts.columns}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className={fieldLabel}>{table.name}</span>
                <ColumnPicker
                  emptyText={editorTexts.noColumns}
                  selected={draft.foreignKey.columns}
                  columns={table.columns.map((column) => column.name)}
                  onChange={(columns) => updateForeignKey({ columns })}
                />
              </div>
              <div>
                <span className={fieldLabel}>{referenced?.name ?? '—'}</span>
                <ColumnPicker
                  emptyText={editorTexts.noColumns}
                  selected={draft.foreignKey.referencedColumns}
                  columns={referenced?.columns.map((column) => column.name) ?? []}
                  onChange={(referencedColumns) => updateForeignKey({ referencedColumns })}
                />
              </div>
            </div>
            {columnsMismatch && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                {foreignKeyTexts.columnsMismatch}
              </p>
            )}
          </section>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={fieldLabel}>{editorTexts.onDelete}</label>
              <select
                value={draft.foreignKey.onDelete ?? ''}
                className={inputField}
                onChange={(event) => updateForeignKey({ onDelete: event.target.value })}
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
                  value={draft.foreignKey.onUpdate ?? ''}
                  className={inputField}
                  onChange={(event) => updateForeignKey({ onUpdate: event.target.value })}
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

          {(supportsMatch(model.dialect) || supportsDeferrable(model.dialect)) && (
            <div className="grid grid-cols-2 gap-3">
              {supportsMatch(model.dialect) && (
                <div>
                  <label className={fieldLabel}>{foreignKeyTexts.match}</label>
                  <select
                    title={foreignKeyTexts.matchHint}
                    value={draft.foreignKey.match ?? ''}
                    className={inputField}
                    onChange={(event) => updateForeignKey({ match: event.target.value })}
                  >
                    <option value="">MATCH SIMPLE</option>
                    <option value="FULL">MATCH FULL</option>
                  </select>
                </div>
              )}
              {supportsDeferrable(model.dialect) && (
                <div>
                  <label className={fieldLabel}>{editorTexts.deferral.label}</label>
                  <DeferrableSelect
                    className={inputField}
                    deferrable={draft.foreignKey.deferrable}
                    initiallyDeferred={draft.foreignKey.initiallyDeferred}
                    onChange={(deferral) => updateForeignKey(deferral)}
                  />
                </div>
              )}
            </div>
          )}

          {supportsConstraintComments(model.dialect) && (
            <div>
              <label className={fieldLabel}>{editorTexts.comment}</label>
              <input
                value={draft.foreignKey.comment ?? ''}
                className={inputField}
                onChange={(event) => updateForeignKey({ comment: event.target.value })}
              />
            </div>
          )}
        </div>
      )}
    </FloatingWindow>
  );
};

export default ForeignKeyWindow;
