import React from 'react';
import ListInput from './ListInput';
import { Plus, Trash2 } from 'lucide-react';
import type { TabProps } from './EditorTypes';
import { useTranslation } from '../../../i18n/useTranslation';
import { constraintNames, uniqueName } from '../../functions/ModelEditing';
import {
  accentLink,
  cardClass,
  compactInput,
  iconButton,
  toggleChip,
} from '../../components/FormStyles';
import type { LynxDialect, ModelIndex } from '../../../../interfaces/LynxModelerInterfaces';

const indexMethods: Record<LynxDialect, string[]> = {
  mysql: ['', 'BTREE', 'HASH', 'FULLTEXT', 'SPATIAL'],
  oracle: ['', 'BITMAP'],
  postgres: ['', 'btree', 'hash', 'gin', 'gist', 'brin'],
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

  return (
    <div className="p-3 space-y-2">
      <p className="text-[11px] text-gray-400 dark:text-zinc-500">{editorTexts.columnsHint}</p>
      {table.indexes.length === 0 && <p className="text-xs text-gray-400">{editorTexts.noItems}</p>}
      {table.indexes.map((index, indexPosition) => (
        <div
          key={indexPosition}
          className={`${cardClass} grid grid-cols-[1fr_auto_7rem_2fr_auto] gap-2 items-center space-y-0`}
        >
          <input
            value={index.name}
            title={editorTexts.name}
            className={`${compactInput} font-mono`}
            onChange={(event) => updateIndex(indexPosition, 'name', { name: event.target.value })}
          />
          <button
            title={editorTexts.unique}
            className={toggleChip(index.unique)}
            onClick={() => updateIndex(indexPosition, 'unique', { unique: !index.unique })}
          >
            UQ
          </button>
          <select
            title={editorTexts.method}
            value={index.method ?? ''}
            className={compactInput}
            onChange={(event) =>
              updateIndex(indexPosition, 'method', { method: event.target.value })
            }
          >
            {indexMethods[model.dialect].map((method) => (
              <option key={method} value={method}>
                {method || editorTexts.actions.none}
              </option>
            ))}
          </select>
          <ListInput
            values={index.columns}
            placeholder={editorTexts.columnsLabel}
            onChange={(columns) => updateIndex(indexPosition, 'columns', { columns })}
          />
          <button
            title={editorTexts.remove}
            className={`${iconButton} hover:!text-rose-500`}
            onClick={() =>
              updateTable((current) => ({
                ...current,
                indexes: current.indexes.filter((_index, position) => position !== indexPosition),
              }))
            }
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      <button className={accentLink} onClick={addIndex}>
        <Plus className="w-3.5 h-3.5" /> {editorTexts.addIndex}
      </button>
    </div>
  );
};

export default IndexesTab;
