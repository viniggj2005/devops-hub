import React, { useState } from 'react';
import type { ModelChange } from './EditorTypes';
import { generateId } from '../../functions/ModelEditing';
import { useTranslation } from '../../../i18n/useTranslation';
import { schemaNamesOf } from '../../functions/SchemaEditing';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { typeUsage, updateUserType } from '../../functions/TypeEditing';
import { baseTypeListId, parseOptionalNumber, typeListId } from './EditorTypes';
import type {
  LynxModel,
  UserType,
  TypeAttribute,
} from '../../../../interfaces/LynxModelerInterfaces';
import {
  accentLink,
  compactInput,
  fieldLabel,
  iconButton,
  inputField,
  sectionTitle,
  toggleChip,
} from '../../components/FormStyles';

interface TypeEditorProps {
  model: LynxModel;
  userType: UserType;
  change: ModelChange;
}

const moveItem = <Item,>(items: Item[], position: number, offset: number) => {
  const moved = [...items];
  const [item] = moved.splice(position, 1);
  moved.splice(position + offset, 0, item);
  return moved;
};

const TypeEditor: React.FC<TypeEditorProps> = ({ model, userType, change }) => {
  const { dictionary, formatMessage } = useTranslation();
  const typeTexts = dictionary.lynxmodeler.types;
  const editorTexts = dictionary.lynxmodeler.editor;
  const [newValue, setNewValue] = useState('');
  const usage = typeUsage(model, userType);

  const update = (patch: Partial<UserType>, field?: string) =>
    change(
      (current) => updateUserType(current, userType.id, (previous) => ({ ...previous, ...patch })),
      field && `type:${userType.id}:${field}`
    );

  const updateAttribute = (attributeId: string, patch: Partial<TypeAttribute>, field: string) =>
    update(
      {
        attributes: userType.attributes.map((attribute) =>
          attribute.id === attributeId ? { ...attribute, ...patch } : attribute
        ),
      },
      `${attributeId}:${field}`
    );

  const addValue = () => {
    const value = newValue.trim();
    if (!value || userType.values.includes(value)) return;
    update({ values: [...userType.values, value] });
    setNewValue('');
  };

  const addAttribute = () =>
    update({
      attributes: [
        ...userType.attributes,
        {
          id: generateId(),
          name: `field_${userType.attributes.length + 1}`,
          dataType: model.dialect === 'postgres' ? 'text' : 'VARCHAR2',
          length: model.dialect === 'postgres' ? null : 255,
        },
      ],
    });

  return (
    <div className="p-4 space-y-4">
      <div
        className={`grid gap-3 ${model.dialect === 'postgres' ? 'grid-cols-[1fr_9rem]' : 'grid-cols-1'}`}
      >
        <div>
          <label className={fieldLabel}>{editorTexts.name}</label>
          <input
            autoFocus
            value={userType.name}
            className={`${inputField} font-mono`}
            onChange={(event) => update({ name: event.target.value }, 'name')}
          />
        </div>
        {model.dialect === 'postgres' && (
          <div>
            <label className={fieldLabel}>{editorTexts.schema}</label>
            <select
              value={userType.schema}
              className={`${inputField} font-mono`}
              onChange={(event) => update({ schema: event.target.value })}
            >
              {schemaNamesOf(model).map((schema) => (
                <option key={schema} value={schema}>
                  {schema}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div>
        <label className={fieldLabel}>{editorTexts.comment}</label>
        <input
          value={userType.comment ?? ''}
          className={inputField}
          onChange={(event) => update({ comment: event.target.value }, 'comment')}
        />
      </div>

      {userType.kind === 'enum' && (
        <section className="space-y-2">
          <h3 className={sectionTitle}>{typeTexts.values}</h3>
          {userType.values.map((value, valuePosition) => (
            <div key={valuePosition} className="flex items-center gap-1">
              <span className="w-6 text-right text-[10px] tabular-nums text-gray-400">
                {valuePosition + 1}
              </span>
              <input
                value={value}
                className={`${compactInput} font-mono`}
                onChange={(event) =>
                  update(
                    {
                      values: userType.values.map((candidate, position) =>
                        position === valuePosition ? event.target.value : candidate
                      ),
                    },
                    `value:${valuePosition}`
                  )
                }
              />
              <button
                title={editorTexts.moveUp}
                disabled={valuePosition === 0}
                className={iconButton}
                onClick={() => update({ values: moveItem(userType.values, valuePosition, -1) })}
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                title={editorTexts.moveDown}
                disabled={valuePosition === userType.values.length - 1}
                className={iconButton}
                onClick={() => update({ values: moveItem(userType.values, valuePosition, 1) })}
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                title={editorTexts.remove}
                className={`${iconButton} hover:!text-rose-500`}
                onClick={() =>
                  update({
                    values: userType.values.filter(
                      (_value, position) => position !== valuePosition
                    ),
                  })
                }
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <div className="flex items-center gap-1 pl-7">
            <input
              value={newValue}
              placeholder={typeTexts.valuePlaceholder}
              className={`${compactInput} font-mono`}
              onChange={(event) => setNewValue(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && addValue()}
            />
            <button className={accentLink} disabled={!newValue.trim()} onClick={addValue}>
              <Plus className="w-3.5 h-3.5" /> {typeTexts.addValue}
            </button>
          </div>
        </section>
      )}

      {userType.kind === 'composite' && (
        <section className="space-y-2">
          <h3 className={sectionTitle}>{typeTexts.attributes}</h3>
          {userType.attributes.map((attribute, attributePosition) => (
            <div
              key={attribute.id}
              className="grid grid-cols-[1fr_1fr_4rem_3.5rem_auto_auto_auto] gap-1 items-center"
            >
              <input
                value={attribute.name}
                title={editorTexts.name}
                className={`${compactInput} font-mono`}
                onChange={(event) =>
                  updateAttribute(attribute.id, { name: event.target.value }, 'name')
                }
              />
              <input
                value={attribute.dataType}
                title={editorTexts.type}
                list={typeListId(model.dialect)}
                className={`${compactInput} font-mono`}
                onChange={(event) =>
                  updateAttribute(attribute.id, { dataType: event.target.value }, 'type')
                }
              />
              <input
                inputMode="numeric"
                title={editorTexts.length}
                placeholder={editorTexts.length}
                value={attribute.length ?? ''}
                className={`${compactInput} text-right`}
                onChange={(event) =>
                  updateAttribute(
                    attribute.id,
                    { length: parseOptionalNumber(event.target.value) },
                    'length'
                  )
                }
              />
              <input
                inputMode="numeric"
                title={editorTexts.scale}
                placeholder={editorTexts.scale}
                value={attribute.scale ?? ''}
                className={`${compactInput} text-right`}
                onChange={(event) =>
                  updateAttribute(
                    attribute.id,
                    { scale: parseOptionalNumber(event.target.value) },
                    'scale'
                  )
                }
              />
              <button
                title={editorTexts.moveUp}
                disabled={attributePosition === 0}
                className={iconButton}
                onClick={() =>
                  update({ attributes: moveItem(userType.attributes, attributePosition, -1) })
                }
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                title={editorTexts.moveDown}
                disabled={attributePosition === userType.attributes.length - 1}
                className={iconButton}
                onClick={() =>
                  update({ attributes: moveItem(userType.attributes, attributePosition, 1) })
                }
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                title={editorTexts.remove}
                className={`${iconButton} hover:!text-rose-500`}
                onClick={() =>
                  update({
                    attributes: userType.attributes.filter(
                      (candidate) => candidate.id !== attribute.id
                    ),
                  })
                }
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <button className={accentLink} onClick={addAttribute}>
            <Plus className="w-3.5 h-3.5" /> {typeTexts.addAttribute}
          </button>
        </section>
      )}

      {userType.kind === 'domain' && (
        <section className="space-y-3">
          <div className="grid grid-cols-[1fr_5rem_5rem_auto] gap-2 items-end">
            <div>
              <label className={fieldLabel}>{typeTexts.baseType}</label>
              <input
                value={userType.baseType ?? ''}
                list={baseTypeListId(model.dialect)}
                className={`${inputField} font-mono`}
                onChange={(event) => update({ baseType: event.target.value }, 'baseType')}
              />
            </div>
            <div>
              <label className={fieldLabel}>{editorTexts.length}</label>
              <input
                inputMode="numeric"
                value={userType.length ?? ''}
                className={`${inputField} text-right`}
                onChange={(event) =>
                  update({ length: parseOptionalNumber(event.target.value) }, 'length')
                }
              />
            </div>
            <div>
              <label className={fieldLabel}>{editorTexts.scale}</label>
              <input
                inputMode="numeric"
                value={userType.scale ?? ''}
                className={`${inputField} text-right`}
                onChange={(event) =>
                  update({ scale: parseOptionalNumber(event.target.value) }, 'scale')
                }
              />
            </div>
            <button
              title={typeTexts.notNull}
              className={`${toggleChip(userType.notNull)} !h-8`}
              onClick={() => update({ notNull: !userType.notNull })}
            >
              NN
            </button>
          </div>
          <div>
            <label className={fieldLabel}>{editorTexts.defaultValue}</label>
            <input
              value={userType.defaultValue ?? ''}
              className={`${inputField} font-mono`}
              onChange={(event) => update({ defaultValue: event.target.value }, 'default')}
            />
          </div>
          <div>
            <label className={fieldLabel}>{typeTexts.check}</label>
            <input
              value={userType.check ?? ''}
              placeholder="VALUE > 0"
              className={`${inputField} font-mono`}
              onChange={(event) => update({ check: event.target.value }, 'check')}
            />
            <p className="mt-1 text-[11px] text-gray-400">{typeTexts.checkHint}</p>
          </div>
        </section>
      )}

      <p className="text-[11px] text-gray-400 dark:text-zinc-500" title={usage.join('\n')}>
        {usage.length ? formatMessage(typeTexts.usedBy, { count: usage.length }) : typeTexts.unused}
      </p>
    </div>
  );
};

export default TypeEditor;
