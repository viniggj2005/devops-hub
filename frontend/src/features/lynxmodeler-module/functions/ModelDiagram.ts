import { tableKey, sanitizeAnchors } from '../../shared/diagram/functions/DiagramLayout';
import type {
  LynxModel,
  ModelTable,
  ModelColumn,
  ModelLayout,
  ModelForeignKey,
} from '../../../interfaces/LynxModelerInterfaces';
import type {
  DiagramPoint,
  DatabaseDiagram,
  DiagramRelation,
  SavedDiagramLayout,
} from '../../../interfaces/DiagramInterfaces';

const timestampPrefix = 'TIMESTAMP ';

export const formatColumnType = (
  column: Pick<ModelColumn, 'dataType' | 'length' | 'scale' | 'dimensions'>
) => {
  const typeName = column.dataType.trim();
  const arraySuffix = '[]'.repeat(column.dimensions ?? 0);
  if (column.length === null || column.length === undefined) return `${typeName}${arraySuffix}`;
  const typeArguments =
    column.scale === null || column.scale === undefined
      ? `${column.length}`
      : `${column.length},${column.scale}`;
  if (
    typeName.length > timestampPrefix.length &&
    typeName.toUpperCase().startsWith(timestampPrefix)
  ) {
    const baseName = typeName.slice(0, timestampPrefix.length - 1);
    return `${baseName}(${typeArguments})${typeName.slice(timestampPrefix.length - 1)}${arraySuffix}`;
  }
  return `${typeName}(${typeArguments})${arraySuffix}`;
};

export const relationNameOf = (table: ModelTable, foreignKeyIndex: number) =>
  table.foreignKeys[foreignKeyIndex].name || `fk_${foreignKeyIndex + 1}`;

export const updateRelation = (
  model: LynxModel,
  tableId: string,
  relationName: string,
  patch: Partial<ModelForeignKey>
): LynxModel => ({
  ...model,
  tables: model.tables.map((table) =>
    table.id === tableId
      ? {
          ...table,
          foreignKeys: table.foreignKeys.map((foreignKey, foreignKeyIndex) =>
            relationNameOf(table, foreignKeyIndex) === relationName
              ? { ...foreignKey, ...patch }
              : foreignKey
          ),
        }
      : table
  ),
});

const uniqueColumnsOf = (table: ModelTable) => {
  const singleColumns = [
    ...table.uniques.map((unique) => unique.columns),
    ...table.indexes.filter((index) => index.unique).map((index) => index.columns),
  ].filter((columns) => columns.length === 1);
  return new Set(singleColumns.map((columns) => columns[0]));
};

export const tableKeyOf = (table: ModelTable) => tableKey(table.schema, table.name);

export function tablesToDiagram(modelTables: ModelTable[]): DatabaseDiagram {
  const tablesById = new Map(modelTables.map((table) => [table.id, table]));
  const relations: DiagramRelation[] = [];

  const tables = modelTables.map((table) => {
    const uniqueColumns = uniqueColumnsOf(table);
    const primaryKeyColumns = new Set(table.primaryKey?.columns ?? []);
    const foreignKeyColumns = new Set(
      table.foreignKeys.flatMap((foreignKey) => foreignKey.columns)
    );
    table.foreignKeys.forEach((foreignKey, foreignKeyIndex) => {
      const referenced = tablesById.get(foreignKey.referencedTableId);
      if (!referenced) return;
      relations.push({
        name: relationNameOf(table, foreignKeyIndex),
        color: foreignKey.color ?? null,
        label: foreignKey.label ?? null,
        sourceTable: table.name,
        sourceSchema: table.schema,
        targetTable: referenced.name,
        targetSchema: referenced.schema,
        sourceColumns: foreignKey.columns,
        targetColumns: foreignKey.referencedColumns,
      });
    });
    return {
      kind: 'r',
      name: table.name,
      schema: table.schema,
      comment: table.comment || null,
      columns: table.columns.map((column) => ({
        name: column.name,
        dataType: formatColumnType(column),
        isUnique: uniqueColumns.has(column.name),
        isPrimaryKey: primaryKeyColumns.has(column.name),
        isForeignKey: foreignKeyColumns.has(column.name),
        notNull: column.notNull || primaryKeyColumns.has(column.name),
      })),
    };
  });

  return { truncated: false, tables, relations };
}

interface LayoutKeyMaps {
  tableKeyById: Map<string, string>;
  tableIdByKey: Map<string, string>;
  edgeKeyById: Map<string, string>;
  edgeIdByKey: Map<string, string>;
}

const edgeIdOf = (table: ModelTable, foreignKeyIndex: number) =>
  `${table.id}:${relationNameOf(table, foreignKeyIndex)}`;

const hiddenEdgeIdsOf = (tables: ModelTable[], visibleTables: ModelTable[]) => {
  const visibleIds = new Set(visibleTables.map((table) => table.id));
  return new Set(
    tables.flatMap((table) =>
      table.foreignKeys.flatMap((foreignKey, foreignKeyIndex) =>
        visibleIds.has(table.id) && visibleIds.has(foreignKey.referencedTableId)
          ? []
          : [edgeIdOf(table, foreignKeyIndex)]
      )
    )
  );
};

const pickKeys = <Value>(record: Record<string, Value>, keys: Set<string>) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => keys.has(key)));

const layoutKeyMaps = (tables: ModelTable[]): LayoutKeyMaps => {
  const maps: LayoutKeyMaps = {
    tableKeyById: new Map(),
    tableIdByKey: new Map(),
    edgeKeyById: new Map(),
    edgeIdByKey: new Map(),
  };
  for (const table of tables) {
    const key = tableKeyOf(table);
    maps.tableKeyById.set(table.id, key);
    maps.tableIdByKey.set(key, table.id);
    table.foreignKeys.forEach((_foreignKey, foreignKeyIndex) => {
      const relationName = relationNameOf(table, foreignKeyIndex);
      const edgeId = edgeIdOf(table, foreignKeyIndex);
      const edgeKey = `${key}:${relationName}`;
      maps.edgeKeyById.set(edgeId, edgeKey);
      maps.edgeIdByKey.set(edgeKey, edgeId);
    });
  }
  return maps;
};

const remapKeys = <Value>(record: Record<string, Value>, keyMap: Map<string, string>) =>
  Object.fromEntries(
    Object.entries(record).flatMap(([key, value]) => {
      const mappedKey = keyMap.get(key);
      return mappedKey ? [[mappedKey, value] as const] : [];
    })
  );

export const canvasPositions = (
  tables: ModelTable[],
  positions: Record<string, DiagramPoint>
): Record<string, DiagramPoint> => remapKeys(positions, layoutKeyMaps(tables).tableKeyById);

export function modelToCanvasLayout(model: LynxModel): SavedDiagramLayout {
  const maps = layoutKeyMaps(model.tables);
  return {
    keysOnly: model.layout.keysOnly,
    lineStyle: model.layout.lineStyle,
    positions: remapKeys(model.layout.positions, maps.tableKeyById),
    edges: remapKeys(model.layout.edges, maps.edgeKeyById),
    anchors: remapKeys(sanitizeAnchors(model.layout.anchors), maps.edgeKeyById),
  };
}

export function canvasLayoutToModel(
  model: LynxModel,
  layout: SavedDiagramLayout,
  visibleTables: ModelTable[] = model.tables
): ModelLayout {
  const maps = layoutKeyMaps(visibleTables);
  const hiddenEdgeIds = hiddenEdgeIdsOf(model.tables, visibleTables);
  return {
    keysOnly: layout.keysOnly,
    lineStyle: layout.lineStyle,
    positions: { ...model.layout.positions, ...remapKeys(layout.positions, maps.tableIdByKey) },
    edges: {
      ...pickKeys(model.layout.edges, hiddenEdgeIds),
      ...remapKeys(layout.edges, maps.edgeIdByKey),
    },
    anchors: {
      ...pickKeys(model.layout.anchors, hiddenEdgeIds),
      ...remapKeys(layout.anchors, maps.edgeIdByKey),
    },
  };
}
