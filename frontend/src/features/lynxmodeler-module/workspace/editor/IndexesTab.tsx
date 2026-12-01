import React from 'react';
import ListInput from './ListInput';
import { Plus, Trash2 } from 'lucide-react';
import type { TabProps } from './EditorTypes';
import { useTranslation } from '../../../i18n/useTranslation';
import { useIndexPreview } from '../../hooks/useIndexPreview';
import { constraintNames, uniqueName } from '../../functions/ModelEditing';
import {
  cardClass,
  accentLink,
  fieldLabel,
  iconButton,
  toggleChip,
  compactInput,
  segmentButton,
} from '../../components/FormStyles';
import type {
  LynxModel,
  ModelIndex,
  ModelTable,
  LynxDialect,
} from '../../../../interfaces/LynxModelerInterfaces';

const indexMethods: Record<LynxDialect, string[]> = {
  mysql: ['', 'BTREE', 'HASH', 'FULLTEXT', 'SPATIAL'],
  oracle: ['', 'BITMAP'],
  postgres: ['', 'btree', 'hash', 'gin', 'gist', 'brin'],
};

const previewClass =
  'px-2 py-1.5 rounded-md bg-gray-900/[0.04] dark:bg-black/30 text-[11px] font-mono text-gray-600 dark:text-zinc-300 whitespace-pre-wrap break-all';

interface IndexCardProps {
  model: LynxModel;
  table: ModelTable;
  index: ModelIndex;
  onRemove: () => void;
  onChange: (field: keyof ModelIndex, patch: Partial<ModelIndex>) => void;
}

const IndexCard: React.FC<IndexCardProps> = ({ model, table, index, onChange, onRemove }) => {
  const { dictionary } = useTranslation();
  const editorTexts = dictionary.lynxmodeler.editor;
  const indexTexts = editorTexts.index;
  const preview = useIndexPreview(model.dialect, table, index);
  const sqlMode = index.definition !== undefined;
  const supportsWhere = model.dialect === 'postgres';

  const switchToSql = () =>
    onChange('definition', {
      definition: preview || `CREATE INDEX ${index.name} ON ${table.name} ()`,
    });

  return (
    <div className={cardClass}>
      <div className="flex items-center gap-2">
        <input
          value={index.name}
          title={editorTexts.name}
          className={`${compactInput} font-mono flex-1`}
          onChange={(event) => onChange('name', { name: event.target.value })}
        />
        {!sqlMode && (
          <>
            <button
              title={editorTexts.unique}
              className={toggleChip(index.unique)}
              onClick={() => onChange('unique', { unique: !index.unique })}
            >
              UQ
            </button>
            <select
              title={editorTexts.method}
              value={index.method ?? ''}
              className={`${compactInput} !w-28`}
              onChange={(event) => onChange('method', { method: event.target.value })}
            >
              {indexMethods[model.dialect].map((method) => (
                <option key={method} value={method}>
                  {method || editorTexts.actions.none}
                </option>
              ))}
            </select>
          </>
        )}
        <div className="flex gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-white/5">
          <button
            title={indexTexts.columnsModeHint}
            className={segmentButton(!sqlMode)}
            onClick={() => sqlMode && onChange('definition', { definition: undefined })}
          >
            {indexTexts.columnsMode}
          </button>
          <button
            title={indexTexts.sqlModeHint}
            className={segmentButton(sqlMode)}
            onClick={() => !sqlMode && switchToSql()}
          >
            SQL
          </button>
        </div>
        <button
          title={editorTexts.remove}
          className={`${iconButton} hover:!text-rose-500`}
          onClick={onRemove}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {sqlMode ? (
        <div>
          <label className={fieldLabel}>{indexTexts.definition}</label>
          <textarea
            rows={3}
            spellCheck={false}
            value={index.definition ?? ''}
            className={`${compactInput} !h-auto py-1.5 font-mono resize-y`}
            onChange={(event) => onChange('definition', { definition: event.target.value })}
          />
          <p className="mt-1 text-[10px] text-gray-400 dark:text-zinc-500">
            {indexTexts.definitionHint}
          </p>
        </div>
      ) : (
        <>
          <div className={`grid gap-2 ${supportsWhere ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <div>
              <label className={fieldLabel}>{editorTexts.columnsLabel}</label>
              <ListInput
                values={index.columns}
                placeholder={editorTexts.columnsLabel}
                onChange={(columns) => onChange('columns', { columns })}
              />
            </div>
            {supportsWhere && (
              <div>
                <label className={fieldLabel}>{indexTexts.where}</label>
                <input
                  value={index.where ?? ''}
                  spellCheck={false}
                  placeholder={indexTexts.wherePlaceholder}
                  className={`${compactInput} font-mono`}
                  onChange={(event) => onChange('where', { where: event.target.value })}
                />
              </div>
            )}
          </div>
          {preview && (
            <div>
              <span className={fieldLabel}>{indexTexts.preview}</span>
              <pre className={previewClass}>{preview}</pre>
            </div>
          )}
        </>
      )}
    </div>
  );
};

const IndexesTab: React.FC<TabProps> = ({ model, table, updateTable }) => {
  const { dictionary } = useTranslation();
  const editorTexts = dictionary.lynxmodeler.editor;

  const updateIndex = (
    indexPosition: number,
    field: keyof ModelIndex,
    patch: Partial<ModelIndex>
  ) =>
    updateTable(
      (current) => ({
        ...current,
        indexes: current.indexes.map((index, position) =>
          position === indexPosition ? { ...index, ...patch } : index
        ),
      }),
      `${table.id}:idx:${indexPosition}:${field}`
    );

  const addIndex = () =>
    updateTable((current) => ({
      ...current,
      indexes: [
        ...current.indexes,
        {
          name: uniqueName(`${current.name}_idx`, constraintNames(model)),
          unique: false,
          columns: [],
        },
      ],
    }));

  const removeIndex = (indexPosition: number) =>
    updateTable((current) => ({
      ...current,
      indexes: current.indexes.filter((_index, position) => position !== indexPosition),
    }));

  return (
    <div className="p-3 space-y-2">
      <p className="text-[11px] text-gray-400 dark:text-zinc-500">{editorTexts.columnsHint}</p>
      {table.indexes.length === 0 && <p className="text-xs text-gray-400">{editorTexts.noItems}</p>}
      {table.indexes.map((index, indexPosition) => (
        <IndexCard
          key={indexPosition}
          model={model}
          table={table}
          index={index}
          onRemove={() => removeIndex(indexPosition)}
          onChange={(field, patch) => updateIndex(indexPosition, field, patch)}
        />
      ))}
      <button className={accentLink} onClick={addIndex}>
        <Plus className="w-3.5 h-3.5" /> {editorTexts.addIndex}
      </button>
    </div>
  );
};

export default IndexesTab;
