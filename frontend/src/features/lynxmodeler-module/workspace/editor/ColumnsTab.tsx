import React, { useEffect, useState } from 'react';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from '../../../i18n/useTranslation';
import { type TabProps, typeListId, parseOptionalNumber } from './EditorTypes';
import { accentLink, compactInput, iconButton, toggleChip } from '../../components/FormStyles';
import {
  uniqueName,
  createColumn,
  removeColumn,
  renameColumn,
  constraintNames,
} from '../../functions/ModelEditing';
import { typeMatches } from '../../functions/TypeEditing';
import { supportsIdentity } from '../../functions/ConstraintSupport';
import { defaultListId, defaultSuggestions } from '../../functions/DefaultSuggestions';
import type {
  ModelTable,
  ModelColumn,
  ModelUniqueConstraint,
} from '../../../../interfaces/LynxModelerInterfaces';

const headerCell =
  'px-1 py-1.5 text-left text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-zinc-500';

const togglePrimaryKey = (table: ModelTable, columnName: string): ModelTable => {
  const currentColumns = table.primaryKey?.columns ?? [];
  const isMember = currentColumns.includes(columnName);
  const columns = isMember
    ? currentColumns.filter((name) => name !== columnName)
    : [...currentColumns, columnName];
  return {
    ...table,
    primaryKey: columns.length
      ? { name: table.primaryKey?.name || `${table.name}_pk`, columns }
      : null,
    columns: isMember
      ? table.columns
      : table.columns.map((column) =>
          column.name === columnName ? { ...column, notNull: true } : column
        ),
  };
};

const dropIndicator = {
  before: '[&>td]:bg-indigo-500/5 [&>td]:shadow-[inset_0_2px_0_0_rgb(99,102,241)]',
  after: '[&>td]:bg-indigo-500/5 [&>td]:shadow-[inset_0_-2px_0_0_rgb(99,102,241)]',
};

const coversOnlyColumn =(unique: ModelUniqueConstraint, columnName: string) =>
  unique.columns.length === 1 && unique.columns[0] === columnName;

const toggleUnique = (table: ModelTable, columnName: string, takenNames: string[]): ModelTable => {
  const isUnique = table.uniques.some((unique) => coversOnlyColumn(unique, columnName));
  return {
    ...table,
    uniques: isUnique
      ? table.uniques.filter((unique) => !coversOnlyColumn(unique, columnName))
      : [
          ...table.uniques,
          { name: uniqueName(`${table.name}_${columnName}_uq`, takenNames), columns: [columnName] },
        ],
  };
};

const ColumnsTab: React.FC<TabProps> = ({ model, table, catalog, change, updateTable }) => {
  const { dictionary } = useTranslation();
  const editorTexts = dictionary.lynxmodeler.editor;
  const primaryKeyColumns = new Set(table.primaryKey?.columns ?? []);
  const [grabbedColumnId, setGrabbedColumnId] = useState<string | null>(null);
  const [draggedColumnId, setDraggedColumnId] = useState<string | null>(null);
  const [dropTargetColumnId, setDropTargetColumnId] = useState<string | null>(null);

  useEffect(() => {
    if (!grabbedColumnId) return;
    const releaseGrab = () => setGrabbedColumnId(null);
    window.addEventListener('mouseup', releaseGrab);
    return () => window.removeEventListener('mouseup', releaseGrab);
  }, [grabbedColumnId]);
  const findCatalogType = (dataType: string) =>
    catalog.find((option) => option.name.toLowerCase() === dataType.trim().toLowerCase());
  const isUserType = (dataType: string) =>
    model.types.some((userType) => typeMatches(dataType, userType));

  const updateColumn = (columnId: string, field: keyof ModelColumn, patch: Partial<ModelColumn>) =>
    updateTable(
      (current) => ({
        ...current,
        columns: current.columns.map((column) =>
          column.id === columnId ? { ...column, ...patch } : column
        ),
      }),
      `${table.id}:${columnId}:${field}`
    );

  const acceptsLength = (dataType: string) => {
    const knownType = findCatalogType(dataType);
    return knownType ? knownType.length !== 'none' && knownType.category !== 'datetime' : !isUserType(dataType);
  };

  const changeType = (column: ModelColumn, dataType: string) => {
    const knownType = findCatalogType(dataType);
    const keepsLength = acceptsLength(dataType);
    const losesIdentity = Boolean(knownType) && !supportsIdentity(model.dialect, { ...column, dataType });
    updateColumn(column.id, 'dataType', {
      dataType,
      length: keepsLength ? column.length : null,
      scale: keepsLength && knownType?.scale !== false ? column.scale : null,
      ...(losesIdentity ? { identity: false } : {}),
    });
  };

  const moveColumn = (sourceColumnId: string, targetColumnId: string) =>
    updateTable((current) => {
      const sourcePosition = current.columns.findIndex((column) => column.id === sourceColumnId);
      const targetPosition = current.columns.findIndex((column) => column.id === targetColumnId);
      if (sourcePosition < 0 || targetPosition < 0) return current;
      const columns = [...current.columns];
      const [moved] = columns.splice(sourcePosition, 1);
      columns.splice(targetPosition, 0, moved);
      return { ...current, columns };
    });

  const draggedPosition = table.columns.findIndex((column) => column.id === draggedColumnId);

  const finishDrag = () => {
    setGrabbedColumnId(null);
    setDraggedColumnId(null);
    setDropTargetColumnId(null);
  };

  const addColumn = () =>
    updateTable((current) => ({
      ...current,
      columns: [...current.columns, createColumn(current, model.dialect)],
    }));

  return (
    <div className="p-3 space-y-2">
      {table.columns.length === 0 ? (
        <p className="px-1 py-4 text-xs text-gray-400">{editorTexts.noColumns}</p>
      ) : (
        <table className="w-full border-separate border-spacing-y-1">
          <thead>
            <tr>
              <th className={`${headerCell} w-6`} />
              <th className={`${headerCell} w-[18%]`}>{editorTexts.name}</th>
              <th className={`${headerCell} w-[16%]`}>{editorTexts.type}</th>
              <th className={`${headerCell} w-14`}>{editorTexts.length}</th>
              <th className={`${headerCell} w-12`}>{editorTexts.scale}</th>
              <th className={`${headerCell} w-[136px]`} />
              <th className={`${headerCell} w-[14%]`}>{editorTexts.defaultValue}</th>
              <th className={headerCell}>{editorTexts.comment}</th>
              <th className={`${headerCell} w-8`} />
            </tr>
          </thead>
          <tbody>
            {table.columns.map((column, columnPosition) => {
              const catalogType = findCatalogType(column.dataType);
              const userType = isUserType(column.dataType);
              const supportsScale = !userType && (catalogType?.scale ?? true);
              const supportsLength = acceptsLength(column.dataType);
              const identityAllowed = supportsIdentity(model.dialect, column);
              const identityActive = column.identity && identityAllowed;
              const isDropTarget =
                dropTargetColumnId === column.id && draggedColumnId !== null && draggedColumnId !== column.id;
              const dropPlacement = draggedPosition < columnPosition ? dropIndicator.after : dropIndicator.before;
              return (
                <tr
                  key={column.id}
                  draggable={grabbedColumnId === column.id}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', column.name);
                    setDraggedColumnId(column.id);
                  }}
                  onDragEnd={finishDrag}
                  onDragOver={(event) => {
                    if (draggedColumnId === null || draggedColumnId === column.id) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    if (dropTargetColumnId !== column.id) setDropTargetColumnId(column.id);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (draggedColumnId !== null && draggedColumnId !== column.id) {
                      moveColumn(draggedColumnId, column.id);
                    }
                    finishDrag();
                  }}
                  className={`align-middle ${isDropTarget ? dropPlacement : ''} ${
                    draggedColumnId === column.id ? 'opacity-40' : ''
                  }`}
                >
                  <td className="px-0.5">
                    <div
                      title={editorTexts.dragToReorder}
                      onMouseDown={() => setGrabbedColumnId(column.id)}
                      className="h-7 flex items-center justify-center rounded-md text-gray-300 dark:text-zinc-600 hover:text-gray-600 dark:hover:text-zinc-300 cursor-grab active:cursor-grabbing"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </div>
                  </td>
                  <td className="px-1">
                    <input
                      value={column.name}
                      title={editorTexts.name}
                      className={`${compactInput} font-mono`}
                      onChange={(event) =>
                        change(
                          (current) =>
                            renameColumn(current, table.id, column.id, event.target.value),
                          `${table.id}:${column.id}:name`
                        )
                      }
                    />
                  </td>
                  <td className="px-1">
                    <input
                      value={column.dataType}
                      title={editorTexts.type}
                      list={typeListId(model.dialect)}
                      className={`${compactInput} font-mono`}
                      onChange={(event) => changeType(column, event.target.value)}
                    />
                  </td>
                  <td className="px-1">
                    <input
                      inputMode="numeric"
                      title={editorTexts.length}
                      disabled={!supportsLength && column.length == null}
                      value={column.length ?? ''}
                      className={`${compactInput} text-right disabled:opacity-30`}
                      onChange={(event) =>
                        updateColumn(column.id, 'length', {
                          length: parseOptionalNumber(event.target.value),
                        })
                      }
                    />
                  </td>
                  <td className="px-1">
                    <input
                      inputMode="numeric"
                      title={editorTexts.scale}
                      disabled={!supportsScale && column.scale == null}
                      value={column.scale ?? ''}
                      className={`${compactInput} text-right disabled:opacity-30`}
                      onChange={(event) =>
                        updateColumn(column.id, 'scale', {
                          scale: parseOptionalNumber(event.target.value),
                        })
                      }
                    />
                  </td>
                  <td className="px-1">
                    <div className="flex items-center gap-0.5">
                      <button
                        title={editorTexts.flags.PK}
                        className={toggleChip(primaryKeyColumns.has(column.name))}
                        onClick={() =>
                          updateTable((current) => togglePrimaryKey(current, column.name))
                        }
                      >
                        PK
                      </button>
                      <button
                        title={editorTexts.flags.NN}
                        className={toggleChip(column.notNull)}
                        onClick={() =>
                          updateColumn(column.id, 'notNull', { notNull: !column.notNull })
                        }
                      >
                        NN
                      </button>
                      <button
                        title={editorTexts.flags.UQ}
                        className={toggleChip(
                          table.uniques.some((unique) => coversOnlyColumn(unique, column.name))
                        )}
                        onClick={() =>
                          updateTable((current) =>
                            toggleUnique(current, column.name, constraintNames(model))
                          )
                        }
                      >
                        UQ
                      </button>
                      <button
                        disabled={!identityAllowed}
                        title={editorTexts.flags.ID}
                        className={`${toggleChip(identityActive)} disabled:opacity-30 disabled:cursor-not-allowed`}
                        onClick={() =>
                          updateColumn(column.id, 'identity', {
                            identity: !identityActive,
                            defaultValue: identityActive ? column.defaultValue : '',
                          })
                        }
                      >
                        ID
                      </button>
                    </div>
                  </td>
                  <td className="px-1">
                    <input
                      disabled={identityActive}
                      title={editorTexts.defaultHint}
                      value={column.defaultValue ?? ''}
                      list={defaultListId(column.id)}
                      className={`${compactInput} font-mono disabled:opacity-30`}
                      onChange={(event) =>
                        updateColumn(column.id, 'defaultValue', {
                          defaultValue: event.target.value,
                        })
                      }
                    />
                    <datalist id={defaultListId(column.id)}>
                      {defaultSuggestions(model, column, catalog).map((suggestion) => (
                        <option key={suggestion} value={suggestion} />
                      ))}
                    </datalist>
                  </td>
                  <td className="px-1">
                    <input
                      title={editorTexts.comment}
                      value={column.comment ?? ''}
                      className={compactInput}
                      onChange={(event) =>
                        updateColumn(column.id, 'comment', { comment: event.target.value })
                      }
                    />
                  </td>
                  <td className="px-1">
                    <div className="flex items-center justify-end">
                      <button
                        title={editorTexts.remove}
                        className={`${iconButton} hover:!text-rose-500`}
                        onClick={() =>
                          change((current) => removeColumn(current, table.id, column.id))
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <button className={accentLink} onClick={addColumn}>
        <Plus className="w-3.5 h-3.5" /> {editorTexts.addColumn}
      </button>
    </div>
  );
};

export default ColumnsTab;
