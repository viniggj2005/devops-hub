import React from 'react';
import DeferrableSelect from './DeferrableSelect';
import { Plus, Trash2, X } from 'lucide-react';
import type { TabProps } from './EditorTypes';
import { useTranslation } from '../../../i18n/useTranslation';
import { constraintNames, uniqueName } from '../../functions/ModelEditing';
import { excludeMethods, excludeOperators } from '../../functions/ConstraintSupport';
import {
  cardClass,
  accentLink,
  fieldLabel,
  iconButton,
  compactInput,
  sectionTitle,
} from '../../components/FormStyles';
import type {
  ModelExcludeElement,
  ModelExcludeConstraint,
} from '../../../../interfaces/LynxModelerInterfaces';

type ExcludesSectionProps = Pick<TabProps, 'model' | 'table' | 'updateTable'>;

const ExcludesSection: React.FC<ExcludesSectionProps> = ({ model, table, updateTable }) => {
  const { dictionary } = useTranslation();
  const editorTexts = dictionary.lynxmodeler.editor;
  const excludeTexts = editorTexts.exclude;
  const columnListId = `lynx-exclude-columns-${table.id}`;
  const operatorListId = `lynx-exclude-operators-${table.id}`;

  const updateExclude = (
    excludePosition: number,
    field: string,
    patch: Partial<ModelExcludeConstraint>
  ) =>
    updateTable(
      (current) => ({
        ...current,
        excludes: current.excludes.map((exclude, position) =>
          position === excludePosition ? { ...exclude, ...patch } : exclude
        ),
      }),
      `${table.id}:ex:${excludePosition}:${field}`
    );

  const updateElement = (
    exclude: ModelExcludeConstraint,
    excludePosition: number,
    elementPosition: number,
    patch: Partial<ModelExcludeElement>
  ) =>
    updateExclude(excludePosition, `element:${elementPosition}`, {
      elements: exclude.elements.map((element, position) =>
        position === elementPosition ? { ...element, ...patch } : element
      ),
    });

  const addExclude = () =>
    updateTable((current) => ({
      ...current,
      excludes: [
        ...current.excludes,
        {
          name: uniqueName(`${current.name}_ex`, constraintNames(model)),
          method: 'gist',
          elements: [{ expression: current.columns[0]?.name ?? '', operator: '=' }],
        },
      ],
    }));

  return (
    <section className="space-y-2">
      <datalist id={columnListId}>
        {table.columns.map((column) => (
          <option key={column.id} value={column.name} />
        ))}
      </datalist>
      <datalist id={operatorListId}>
        {excludeOperators.map((operator) => (
          <option key={operator} value={operator} />
        ))}
      </datalist>
      <div className="flex items-center justify-between">
        <h3 className={sectionTitle}>{excludeTexts.title}</h3>
        <button className={accentLink} onClick={addExclude}>
          <Plus className="w-3.5 h-3.5" /> {excludeTexts.add}
        </button>
      </div>
      <p className="text-[11px] text-gray-400 dark:text-zinc-500">{excludeTexts.hint}</p>
      {table.excludes.length === 0 && (
        <p className="text-xs text-gray-400">{editorTexts.noItems}</p>
      )}
      {table.excludes.map((exclude, excludePosition) => (
        <div key={excludePosition} className={cardClass}>
          <div className="grid grid-cols-[1fr_7rem_auto] gap-2 items-center">
            <input
              value={exclude.name}
              title={editorTexts.name}
              className={`${compactInput} font-mono`}
              onChange={(event) =>
                updateExclude(excludePosition, 'name', { name: event.target.value })
              }
            />
            <select
              title={editorTexts.method}
              value={exclude.method || 'gist'}
              className={compactInput}
              onChange={(event) =>
                updateExclude(excludePosition, 'method', { method: event.target.value })
              }
            >
              {excludeMethods.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </select>
            <button
              title={editorTexts.remove}
              className={`${iconButton} hover:!text-rose-500`}
              onClick={() =>
                updateTable((current) => ({
                  ...current,
                  excludes: current.excludes.filter(
                    (_exclude, position) => position !== excludePosition
                  ),
                }))
              }
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1">
            <span className={fieldLabel}>{excludeTexts.elements}</span>
            {exclude.elements.map((element, elementPosition) => (
              <div
                key={elementPosition}
                className="grid grid-cols-[1fr_auto_6rem_auto] gap-2 items-center"
              >
                <input
                  value={element.expression}
                  list={columnListId}
                  spellCheck={false}
                  placeholder={excludeTexts.expression}
                  className={`${compactInput} font-mono`}
                  onChange={(event) =>
                    updateElement(exclude, excludePosition, elementPosition, {
                      expression: event.target.value,
                    })
                  }
                />
                <span className="text-[11px] font-semibold text-gray-400">WITH</span>
                <input
                  value={element.operator}
                  list={operatorListId}
                  spellCheck={false}
                  placeholder="="
                  className={`${compactInput} font-mono`}
                  onChange={(event) =>
                    updateElement(exclude, excludePosition, elementPosition, {
                      operator: event.target.value,
                    })
                  }
                />
                <button
                  title={editorTexts.remove}
                  className={`${iconButton} hover:!text-rose-500`}
                  onClick={() =>
                    updateExclude(excludePosition, 'elements', {
                      elements: exclude.elements.filter(
                        (_element, position) => position !== elementPosition
                      ),
                    })
                  }
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <button
              className={accentLink}
              onClick={() =>
                updateExclude(excludePosition, 'elements', {
                  elements: [...exclude.elements, { expression: '', operator: '=' }],
                })
              }
            >
              <Plus className="w-3.5 h-3.5" /> {excludeTexts.addElement}
            </button>
          </div>

          <div className="grid grid-cols-[2fr_1fr] gap-2">
            <div>
              <label className={fieldLabel}>{excludeTexts.where}</label>
              <input
                value={exclude.where ?? ''}
                spellCheck={false}
                placeholder="NOT canceled"
                className={`${compactInput} font-mono`}
                onChange={(event) =>
                  updateExclude(excludePosition, 'where', { where: event.target.value })
                }
              />
            </div>
            <div>
              <label className={fieldLabel}>{editorTexts.deferral.label}</label>
              <DeferrableSelect
                deferrable={exclude.deferrable}
                initiallyDeferred={exclude.initiallyDeferred}
                onChange={(deferral) => updateExclude(excludePosition, 'deferral', deferral)}
              />
            </div>
          </div>
          <div>
            <label className={fieldLabel}>{editorTexts.comment}</label>
            <input
              value={exclude.comment ?? ''}
              className={compactInput}
              onChange={(event) =>
                updateExclude(excludePosition, 'comment', { comment: event.target.value })
              }
            />
          </div>
        </div>
      ))}
    </section>
  );
};

export default ExcludesSection;
