import React from 'react';
import ColumnPicker from './ColumnPicker';
import { Plus, Trash2 } from 'lucide-react';
import type { TabProps } from './EditorTypes';
import { useTranslation } from '../../../i18n/useTranslation';
import { constraintNames, uniqueName } from '../../functions/ModelEditing';
import {
  accentLink,
  cardClass,
  compactInput,
  fieldLabel,
  iconButton,
  sectionTitle,
} from '../../components/FormStyles';
import type {
  ModelCheckConstraint,
  ModelUniqueConstraint,
} from '../../../../interfaces/LynxModelerInterfaces';

const ConstraintsTab: React.FC<TabProps> = ({ model, table, updateTable }) => {
  const { dictionary } = useTranslation();
  const editorTexts = dictionary.lynxmodeler.editor;
  const tableColumns = table.columns.map((column) => column.name);

  const updateUnique = (
    uniquePosition: number,
    field: keyof ModelUniqueConstraint,
    patch: Partial<ModelUniqueConstraint>
  ) =>
    updateTable(
      (current) => ({
        ...current,
        uniques: current.uniques.map((unique, position) =>
          position === uniquePosition ? { ...unique, ...patch } : unique
        ),
      }),
      `${table.id}:uq:${uniquePosition}:${field}`
    );

  const updateCheck = (
    checkPosition: number,
    field: keyof ModelCheckConstraint,
    patch: Partial<ModelCheckConstraint>
  ) =>
    updateTable(
      (current) => ({
        ...current,
        checks: current.checks.map((check, position) =>
          position === checkPosition ? { ...check, ...patch } : check
        ),
      }),
      `${table.id}:ck:${checkPosition}:${field}`
    );

  const addUnique = () =>
    updateTable((current) => ({
      ...current,
      uniques: [
        ...current.uniques,
        { name: uniqueName(`${current.name}_uq`, constraintNames(model)), columns: [] },
      ],
    }));

  const addCheck = () =>
    updateTable((current) => ({
      ...current,
      checks: [
        ...current.checks,
        { name: uniqueName(`${current.name}_ck`, constraintNames(model)), expression: '' },
      ],
    }));

  return (
    <div className="p-3 space-y-5">
      <section className="space-y-2">
        <h3 className={sectionTitle}>{editorTexts.primaryKey}</h3>
        {table.primaryKey ? (
          <div className="grid grid-cols-[1fr_2fr] gap-3 items-start">
            <div>
              <label className={fieldLabel}>{editorTexts.primaryKeyName}</label>
              <input
                value={table.primaryKey.name}
                className={`${compactInput} font-mono`}
                onChange={(event) =>
                  updateTable(
                    (current) => ({
                      ...current,
                      primaryKey: current.primaryKey && {
                        ...current.primaryKey,
                        name: event.target.value,
                      },
                    }),
                    `${table.id}:pk`
                  )
                }
              />
            </div>
            <div>
              <span className={fieldLabel}>{editorTexts.columnsLabel}</span>
              <ColumnPicker
                columns={tableColumns}
                selected={table.primaryKey.columns}
                onChange={(columns) =>
                  updateTable((current) => ({
                    ...current,
                    primaryKey:
                      columns.length && current.primaryKey
                        ? { ...current.primaryKey, columns }
                        : null,
                  }))
                }
              />
            </div>
          </div>
        ) : (
          <p className="text-xs text-gray-400">{editorTexts.noPrimaryKey}</p>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className={sectionTitle}>{editorTexts.uniques}</h3>
          <button className={accentLink} onClick={addUnique}>
            <Plus className="w-3.5 h-3.5" /> {editorTexts.addUnique}
          </button>
        </div>
        {table.uniques.length === 0 && (
          <p className="text-xs text-gray-400">{editorTexts.noItems}</p>
        )}
        {table.uniques.map((unique, uniquePosition) => (
          <div
            key={uniquePosition}
            className={`${cardClass} grid grid-cols-[1fr_2fr_auto] gap-3 items-start space-y-0`}
          >
            <input
              value={unique.name}
              title={editorTexts.name}
              className={`${compactInput} font-mono`}
              onChange={(event) =>
                updateUnique(uniquePosition, 'name', { name: event.target.value })
              }
            />
            <ColumnPicker
              columns={tableColumns}
              selected={unique.columns}
              onChange={(columns) => updateUnique(uniquePosition, 'columns', { columns })}
            />
            <button
              title={editorTexts.remove}
              className={`${iconButton} hover:!text-rose-500`}
              onClick={() =>
                updateTable((current) => ({
                  ...current,
                  uniques: current.uniques.filter(
                    (_unique, position) => position !== uniquePosition
                  ),
                }))
              }
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className={sectionTitle}>{editorTexts.checks}</h3>
          <button className={accentLink} onClick={addCheck}>
            <Plus className="w-3.5 h-3.5" /> {editorTexts.addCheck}
          </button>
        </div>
        {table.checks.length === 0 && (
          <p className="text-xs text-gray-400">{editorTexts.noItems}</p>
        )}
        {table.checks.map((check, checkPosition) => (
          <div
            key={checkPosition}
            className={`${cardClass} grid grid-cols-[1fr_2fr_auto] gap-3 items-center space-y-0`}
          >
            <input
              value={check.name}
              title={editorTexts.name}
              className={`${compactInput} font-mono`}
              onChange={(event) => updateCheck(checkPosition, 'name', { name: event.target.value })}
            />
            <input
              value={check.expression}
              placeholder={editorTexts.expression}
              className={`${compactInput} font-mono`}
              onChange={(event) =>
                updateCheck(checkPosition, 'expression', { expression: event.target.value })
              }
            />
            <button
              title={editorTexts.remove}
              className={`${iconButton} hover:!text-rose-500`}
              onClick={() =>
                updateTable((current) => ({
                  ...current,
                  checks: current.checks.filter((_check, position) => position !== checkPosition),
                }))
              }
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </section>
    </div>
  );
};

export default ConstraintsTab;
