import { useCallback } from 'react';
import { useTableActions } from './useTableActions';
import { useLynxModelerStore } from '../LynxModelerStore';
import { useTranslation } from '../../i18n/useTranslation';
import { schemaNamesOf, visibleSchemaOf } from '../functions/SchemaEditing';
import { removeRelation } from '../functions/ModelEditing';
import { supportedTypeKinds } from '../functions/TypeEditing';
import { colorMenuItems } from '../../shared/diagram/functions/ColorMenu';
import type { DiagramPoint } from '../../../interfaces/DiagramInterfaces';
import type { ContextMenuItem } from '../../shared/components/menus/AccentContextMenu';
import type {
  ModelTable,
  RelationKind,
  UserTypeKind,
} from '../../../interfaces/LynxModelerInterfaces';
import {
  diffWindow,
  tableWindow,
  typesWindow,
  exportWindow,
  schemasWindow,
  relationWindow,
  foreignKeyWindow,
} from '../functions/EditorWindows';
import {
  Copy,
  Plus,
  Code2,
  Link2,
  Pencil,
  Shapes,
  Palette,
  Table2,
  Trash2,
  Unlink,
  FileDiff,
  GitMerge,
  AppWindow,
  FolderTree,
  DatabaseBackup,
} from 'lucide-react';

const SCHEMA_MENU_LIMIT = 6;
const PICKER_START_COLOR = '#6366f1';
const RELATION_MENU_LIMIT = 6;

const relationKinds: RelationKind[] = ['oneToMany', 'oneToOne', 'manyToMany'];

export const useWorkspaceMenus = (onShowDdl: () => void) => {
  const actions = useTableActions();
  const { dictionary, formatMessage } = useTranslation();
  const menuTexts = dictionary.lynxmodeler.menus;
  const workspaceTexts = dictionary.lynxmodeler.workspace;

  const canvasMenuItems = useCallback(
    (point: DiagramPoint): ContextMenuItem[] => {
      const { model, openWindow, applyChange, schemaFilter } = useLynxModelerStore.getState();
      if (!model) return [];
      const colorTexts = dictionary.diagram.relationColor;
      const visibleSchema = visibleSchemaOf(model, schemaFilter);
      const allSchemas = model.dialect === 'postgres' ? schemaNamesOf(model) : [];
      const schemas = visibleSchema ? [visibleSchema] : allSchemas;
      const tableItems: ContextMenuItem[] =
        schemas.length > 1 || visibleSchema
          ? schemas.slice(0, SCHEMA_MENU_LIMIT).map((schema) => ({
              icon: Table2,
              label: formatMessage(menuTexts.newTableInSchema, { schema }),
              onClick: () => actions.createTable(point, schema),
            }))
          : [
              {
                icon: Table2,
                label: menuTexts.newTableHere,
                onClick: () => actions.createTable(point),
              },
            ];
      const typeLabels: Record<UserTypeKind, string> = {
        enum: menuTexts.newEnum,
        domain: menuTexts.newDomain,
        composite: menuTexts.newComposite,
      };
      const typeItems: ContextMenuItem[] = supportedTypeKinds[model.dialect].map((kind) => ({
        icon: Plus,
        label: typeLabels[kind],
        onClick: () => actions.createType(kind),
      }));
      const schemaItems: ContextMenuItem[] =
        model.dialect === 'postgres'
          ? [
              { separator: true },
              {
                icon: FolderTree,
                label: menuTexts.newSchema,
                onClick: () => openWindow(schemasWindow()),
              },
            ]
          : [];
      return [
        ...tableItems,
        { separator: true },
        ...typeItems,
        { icon: Shapes, label: menuTexts.manageTypes, onClick: () => openWindow(typesWindow()) },
        ...schemaItems,
        { separator: true },
        {
          icon: Palette,
          label: colorTexts.modelTitle,
          items: colorMenuItems({
            texts: colorTexts,
            selected: model.edgeColor,
            resetLabel: colorTexts.themeDefault,
            initialColor: PICKER_START_COLOR,
            onChange: (color) =>
              applyChange((current) => ({ ...current, edgeColor: color ?? undefined })),
          }),
        },
        { separator: true },
        { icon: FileDiff, label: menuTexts.compare, onClick: () => openWindow(diffWindow()) },
        {
          icon: DatabaseBackup,
          label: menuTexts.exportToDatabase,
          onClick: () => openWindow(exportWindow()),
        },
        { icon: Code2, label: menuTexts.showDdl, onClick: onShowDdl },
      ];
    },
    [actions, dictionary, formatMessage, menuTexts, onShowDdl]
  );

  const tableMenuItems = useCallback(
    (table: ModelTable): ContextMenuItem[] => {
      const { model, openWindow, startLinking } = useLynxModelerStore.getState();
      const relationLabels: Record<RelationKind, string> = {
        oneToOne: menuTexts.newOneToOne,
        oneToMany: menuTexts.newOneToMany,
        manyToMany: menuTexts.newManyToMany,
      };
      const existingRelations: ContextMenuItem[] = table.foreignKeys
        .slice(0, RELATION_MENU_LIMIT)
        .map((foreignKey) => ({
          icon: Link2,
          label: formatMessage(menuTexts.editRelation, {
            name: foreignKey.name,
            table:
              model?.tables.find((candidate) => candidate.id === foreignKey.referencedTableId)
                ?.name ?? '?',
          }),
          onClick: () => openWindow(foreignKeyWindow(table.id, foreignKey.name)),
        }));
      return [
        {
          icon: Pencil,
          label: menuTexts.editTable,
          onClick: () => openWindow(tableWindow(table.id)),
        },
        { icon: Plus, label: menuTexts.addColumn, onClick: () => actions.appendColumn(table.id) },
        { separator: true },
        {
          icon: GitMerge,
          label: menuTexts.relationship,
          items: [
            ...relationKinds.map((kind) => ({
              icon: GitMerge,
              label: relationLabels[kind],
              onClick: () => startLinking(table.id, kind),
            })),
            { separator: true },
            {
              icon: AppWindow,
              label: menuTexts.relationDialog,
              onClick: () => openWindow(relationWindow(table.id, 'oneToMany')),
            },
          ],
        },
        ...(existingRelations.length ? [{ separator: true }, ...existingRelations] : []),
        { separator: true },
        {
          icon: Shapes,
          label: menuTexts.constraints,
          onClick: () => openWindow(tableWindow(table.id, 'constraints')),
        },
        {
          icon: Copy,
          label: workspaceTexts.duplicateTable,
          onClick: () => actions.duplicate(table.id),
        },
        {
          icon: Trash2,
          label: workspaceTexts.deleteTable,
          danger: true,
          onClick: () => actions.deleteTable(table),
        },
      ];
    },
    [actions, formatMessage, menuTexts, workspaceTexts]
  );

  const relationMenuItems = useCallback(
    (table: ModelTable, foreignKeyName: string): ContextMenuItem[] => {
      const { applyChange, openWindow } = useLynxModelerStore.getState();
      return [
        {
          icon: Pencil,
          label: menuTexts.editRelationShort,
          onClick: () => openWindow(foreignKeyWindow(table.id, foreignKeyName)),
        },
        {
          icon: Unlink,
          label: menuTexts.deleteRelation,
          danger: true,
          onClick: () =>
            applyChange((current) => removeRelation(current, table.id, foreignKeyName)),
        },
      ];
    },
    [menuTexts]
  );

  return { canvasMenuItems, tableMenuItems, relationMenuItems };
};
