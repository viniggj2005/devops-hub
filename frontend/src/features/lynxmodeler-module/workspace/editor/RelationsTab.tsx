import React from 'react';
import ColumnPicker from './ColumnPicker';
import type { TabProps } from './EditorTypes';
import { useLynxModelerStore } from '../../LynxModelerStore';
import { useTranslation } from '../../../i18n/useTranslation';
import { ArrowRight, ExternalLink, Trash2 } from 'lucide-react';
import { relationWindow, tableWindow } from '../../functions/EditorWindows';
import {
  accentLink,
  cardClass,
  compactInput,
  fieldLabel,
  iconButton,
  sectionTitle,
} from '../../components/FormStyles';
import type {
  LynxDialect,
  RelationKind,
  ModelForeignKey,
} from '../../../../interfaces/LynxModelerInterfaces';

export const deleteActions: Record<LynxDialect, string[]> = {
  oracle: ['', 'CASCADE', 'SET NULL'],
  mysql: ['', 'NO ACTION', 'RESTRICT', 'CASCADE', 'SET NULL'],
  postgres: ['', 'NO ACTION', 'RESTRICT', 'CASCADE', 'SET NULL', 'SET DEFAULT'],
};

export const updateActions: Record<LynxDialect, string[]> = {
  oracle: [],
  mysql: ['', 'NO ACTION', 'RESTRICT', 'CASCADE', 'SET NULL'],
  postgres: ['', 'NO ACTION', 'RESTRICT', 'CASCADE', 'SET NULL', 'SET DEFAULT'],
};

const relationKinds: RelationKind[] = ['oneToMany', 'oneToOne', 'manyToMany'];

const RelationsTab: React.FC<TabProps> = ({ model, table, updateTable }) => {
  const { dictionary } = useTranslation();
  const editorTexts = dictionary.lynxmodeler.editor;
  const relationTexts = dictionary.lynxmodeler.relation;
  const { openWindow } = useLynxModelerStore.getState();
  const actionLabel = (action: string) =>
    action
      ? (editorTexts.actions[action as keyof typeof editorTexts.actions] ?? action)
      : editorTexts.actions.none;
  const tableColumns = table.columns.map((column) => column.name);
  const incoming = model.tables.flatMap((source) =>
    source.foreignKeys
      .filter((foreignKey) => foreignKey.referencedTableId === table.id)
      .map((foreignKey) => ({ source, foreignKey }))
  );

  const updateForeignKey = (
    foreignKeyPosition: number,
    field: keyof ModelForeignKey,
    patch: Partial<ModelForeignKey>
  ) =>
    updateTable(
      (current) => ({
        ...current,
        foreignKeys: current.foreignKeys.map((foreignKey, position) =>
          position === foreignKeyPosition ? { ...foreignKey, ...patch } : foreignKey
        ),
      }),
      `${table.id}:fk:${foreignKeyPosition}:${field}`
    );

  const removeForeignKey = (foreignKeyPosition: number) =>
    updateTable((current) => ({
      ...current,
      foreignKeys: current.foreignKeys.filter(
        (_foreignKey, position) => position !== foreignKeyPosition
      ),
    }));

  return (
    <div className="p-3 space-y-4">
      <div className="flex flex-wrap items-center gap-1">
        {relationKinds.map((kind) => (
          <button
            key={kind}
            className={accentLink}
            onClick={() => openWindow(relationWindow(table.id, kind))}
          >
            + {relationTexts.kinds[kind]}
          </button>
        ))}
      </div>

      <section className="space-y-2">
        <h3 className={sectionTitle}>{editorTexts.outgoing}</h3>
        {table.foreignKeys.length === 0 && (
          <p className="text-xs text-gray-400">{editorTexts.noItems}</p>
        )}
        {table.foreignKeys.map((foreignKey, foreignKeyPosition) => {
          const referenced = model.tables.find(
            (candidate) => candidate.id === foreignKey.referencedTableId
          );
          return (
            <div
              key={`${foreignKeyPosition}:${foreignKey.referencedTableId}`}
              className={cardClass}
            >
              <div className="flex items-center gap-2">
                <input
                  value={foreignKey.name}
                  title={editorTexts.name}
                  className={`${compactInput} flex-1 font-mono`}
                  onChange={(event) =>
                    updateForeignKey(foreignKeyPosition, 'name', { name: event.target.value })
                  }
                />
                <ArrowRight className="w-3.5 h-3.5 shrink-0 text-gray-400" />
                <select
                  title={editorTexts.referencedTable}
                  value={foreignKey.referencedTableId}
                  className={`${compactInput} w-44`}
                  onChange={(event) =>
                    updateForeignKey(foreignKeyPosition, 'referencedTableId', {
                      referencedTableId: event.target.value,
                      referencedColumns: [],
                    })
                  }
                >
                  {model.tables.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name}
                    </option>
                  ))}
                </select>
                {referenced && (
                  <button
                    title={editorTexts.openTable}
                    className={iconButton}
                    onClick={() => openWindow(tableWindow(referenced.id, 'relations'))}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  title={editorTexts.remove}
                  className={`${iconButton} hover:!text-rose-500`}
                  onClick={() => removeForeignKey(foreignKeyPosition)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className={fieldLabel}>{table.name}</span>
                  <ColumnPicker
                    columns={tableColumns}
                    selected={foreignKey.columns}
                    emptyText={editorTexts.noColumns}
                    onChange={(columns) =>
                      updateForeignKey(foreignKeyPosition, 'columns', { columns })
                    }
                  />
                </div>
                <div>
                  <span className={fieldLabel}>{referenced?.name ?? '—'}</span>
                  <ColumnPicker
                    emptyText={editorTexts.noColumns}
                    selected={foreignKey.referencedColumns}
                    columns={referenced?.columns.map((column) => column.name) ?? []}
                    onChange={(referencedColumns) =>
                      updateForeignKey(foreignKeyPosition, 'referencedColumns', {
                        referencedColumns,
                      })
                    }
                  />
                </div>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-gray-500 dark:text-zinc-400">
                <span className="shrink-0">{editorTexts.onDelete}</span>
                <select
                  value={foreignKey.onDelete ?? ''}
                  className={`${compactInput} w-36`}
                  onChange={(event) =>
                    updateForeignKey(foreignKeyPosition, 'onDelete', {
                      onDelete: event.target.value,
                    })
                  }
                >
                  {deleteActions[model.dialect].map((action) => (
                    <option key={action} value={action}>
                      {actionLabel(action)}
                    </option>
                  ))}
                </select>
                {updateActions[model.dialect].length > 0 && (
                  <>
                    <span className="shrink-0 ml-2">{editorTexts.onUpdate}</span>
                    <select
                      value={foreignKey.onUpdate ?? ''}
                      className={`${compactInput} w-36`}
                      onChange={(event) =>
                        updateForeignKey(foreignKeyPosition, 'onUpdate', {
                          onUpdate: event.target.value,
                        })
                      }
                    >
                      {updateActions[model.dialect].map((action) => (
                        <option key={action} value={action}>
                          {actionLabel(action)}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </section>

      <section className="space-y-2">
        <h3 className={sectionTitle}>{editorTexts.incoming}</h3>
        {incoming.length === 0 && <p className="text-xs text-gray-400">{editorTexts.noIncoming}</p>}
        {incoming.map(({ source, foreignKey }) => (
          <button
            key={`${source.id}:${foreignKey.name}`}
            onClick={() => openWindow(tableWindow(source.id, 'relations'))}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs hover:bg-gray-50 dark:hover:bg-white/5"
          >
            <span className="font-mono font-semibold text-gray-800 dark:text-zinc-200">
              {source.name}
            </span>
            <span className="font-mono text-gray-400">({foreignKey.columns.join(', ')})</span>
            <ArrowRight className="w-3 h-3 text-gray-400" />
            <span className="font-mono text-gray-500 dark:text-zinc-400">
              {foreignKey.referencedColumns.join(', ')}
            </span>
            <span className="ml-auto font-mono text-[11px] text-gray-400">{foreignKey.name}</span>
          </button>
        ))}
      </section>
    </div>
  );
};

export default RelationsTab;
