import type {
  DraftSeed,
  RelationKind,
  TableWindowTab,
  EditorWindowContent,
} from '../../../interfaces/LynxModelerInterfaces';

export const diffWindow = (): EditorWindowContent => ({ id: 'diff', kind: 'diff' });

export const exportWindow = (): EditorWindowContent => ({ id: 'export', kind: 'export' });

export const schemasWindow = (): EditorWindowContent => ({ id: 'schemas', kind: 'schemas' });

export const typesWindow = (
  typeId: string | null = null,
  seed?: DraftSeed
): EditorWindowContent => ({
  seed,
  typeId,
  id: 'types',
  kind: 'types',
});

export const tableWindow = (
  tableId: string,
  tab: TableWindowTab = 'columns',
  seed?: DraftSeed
): EditorWindowContent => ({
  tab,
  seed,
  tableId,
  kind: 'table',
  id: `table:${tableId}`,
});

export const relationWindow = (
  sourceTableId: string,
  relationKind: RelationKind,
  targetTableId?: string
): EditorWindowContent => ({
  relationKind,
  targetTableId,
  sourceTableId,
  id: 'relation',
  kind: 'relation',
});

export const foreignKeyWindow = (tableId: string, foreignKeyName: string): EditorWindowContent => ({
  tableId,
  foreignKeyName,
  kind: 'foreignKey',
  id: `foreignKey:${tableId}:${foreignKeyName}`,
});
