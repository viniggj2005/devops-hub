import type { DiagramPoint } from '../../../interfaces/DiagramInterfaces';
import type {
  LynxModel,
  ModelTable,
  ModelColumn,
  LynxDialect,
} from '../../../interfaces/LynxModelerInterfaces';

const randomId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);

let recordedIds: { ids: string[]; cursor: number } | null = null;

export const generateId = () => {
  if (!recordedIds) return randomId();
  const { ids, cursor } = recordedIds;
  if (cursor >= ids.length) ids.push(randomId());
  recordedIds.cursor = cursor + 1;
  return ids[cursor];
};

export const withRecordedIds = <Result>(ids: string[], run: () => Result): Result => {
  const previous = recordedIds;
  recordedIds = { ids, cursor: 0 };
  try {
    return run();
  } finally {
    recordedIds = previous;
  }
};

export const defaultSchemaOf = (dialect: LynxDialect) => (dialect === 'postgres' ? 'public' : '');

export const createEmptyModel = (name: string, dialect: LynxDialect): LynxModel => ({
  name,
  dialect,
  version: 1,
  types: [],
  tables: [],
  schemas: [],
  notes: [],
  sequences: [],
  preserved: [],
  format: 'lynxmodeler',
  layout: { keysOnly: false, lineStyle: 'curved', edges: {}, anchors: {}, positions: {} },
});

export const uniqueName = (base: string, existing: string[]) => {
  const taken = new Set(existing.map((name) => name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let suffix = 2;
  while (taken.has(`${base}_${suffix}`.toLowerCase())) suffix++;
  return `${base}_${suffix}`;
};

export const constraintNames = (model: LynxModel) =>
  model.tables.flatMap((table) => [
    ...(table.primaryKey?.name ? [table.primaryKey.name] : []),
    ...table.checks.map((check) => check.name),
    ...table.indexes.map((index) => index.name),
    ...table.uniques.map((unique) => unique.name),
    ...table.excludes.map((exclude) => exclude.name),
    ...table.foreignKeys.map((foreignKey) => foreignKey.name),
  ]);

const identifierColumn = (dialect: LynxDialect): ModelColumn => ({
  id: generateId(),
  name: 'id',
  notNull: true,
  identity: true,
  dataType: dialect === 'oracle' ? 'NUMBER' : 'bigint',
  length: dialect === 'oracle' ? 19 : null,
});

export const createColumn = (table: ModelTable, dialect: LynxDialect): ModelColumn => ({
  id: generateId(),
  notNull: false,
  identity: false,
  name: uniqueName(
    'column',
    table.columns.map((column) => column.name)
  ),
  dataType: dialect === 'oracle' ? 'VARCHAR2' : 'varchar',
  length: 255,
});

export const createTable = (model: LynxModel, schema?: string): ModelTable => {
  const name = uniqueName(
    'new_table',
    model.tables.map((table) => table.name)
  );
  return {
    name,
    id: generateId(),
    schema: schema ?? defaultSchemaOf(model.dialect),
    rules: [],
    checks: [],
    uniques: [],
    indexes: [],
    excludes: [],
    triggers: [],
    foreignKeys: [],
    columns: [identifierColumn(model.dialect)],
    primaryKey: { name: `${name}_pk`, columns: ['id'] },
  };
};

export const addTableAt = (
  model: LynxModel,
  point: DiagramPoint | null,
  schema?: string
): { model: LynxModel; table: ModelTable } => {
  const table = createTable(model, schema);
  const positions = point
    ? { ...model.layout.positions, [table.id]: point }
    : model.layout.positions;
  return {
    table,
    model: { ...model, tables: [...model.tables, table], layout: { ...model.layout, positions } },
  };
};

const serialBaseTypes: Record<string, string> = {
  serial: 'integer',
  bigserial: 'bigint',
  smallserial: 'smallint',
};

type ColumnType = Pick<ModelColumn, 'scale' | 'length' | 'dataType' | 'dimensions'>;

export const referencingColumnType = (column: ColumnType): ColumnType => ({
  scale: column.scale,
  length: column.length,
  dimensions: column.dimensions,
  dataType: serialBaseTypes[column.dataType.toLowerCase()] ?? column.dataType,
});

const sameColumnType = (first: ColumnType, second: ColumnType) =>
  first.dataType === second.dataType &&
  (first.scale ?? null) === (second.scale ?? null) &&
  (first.length ?? null) === (second.length ?? null) &&
  (first.dimensions ?? 0) === (second.dimensions ?? 0);

const swapTable = (model: LynxModel, table: ModelTable): LynxModel => ({
  ...model,
  tables: model.tables.map((candidate) => (candidate.id === table.id ? table : candidate)),
});

const retypedColumnsOf = (previous: ModelTable, next: ModelTable) =>
  new Map(
    next.columns.flatMap((column) => {
      const before = previous.columns.find((candidate) => candidate.id === column.id);
      return before && !sameColumnType(before, column) ? [[column.name, column] as const] : [];
    })
  );

const followReferencedTypes = (
  owner: ModelTable,
  referencedTableId: string,
  retyped: Map<string, ModelColumn>
): ModelTable => {
  const sources = new Map<string, ModelColumn>();
  for (const foreignKey of owner.foreignKeys) {
    if (foreignKey.referencedTableId !== referencedTableId) continue;
    foreignKey.referencedColumns.forEach((referencedName, position) => {
      const referenced = retyped.get(referencedName);
      const ownerColumnName = foreignKey.columns[position];
      if (referenced && ownerColumnName) sources.set(ownerColumnName, referenced);
    });
  }
  let changed = false;
  const columns = owner.columns.map((column) => {
    const referenced = sources.get(column.name);
    if (!referenced) return column;
    const columnType = referencingColumnType(referenced);
    if (sameColumnType(column, columnType)) return column;
    changed = true;
    return { ...column, ...columnType };
  });
  return changed ? { ...owner, columns } : owner;
};

const propagateReferencedTypes = (
  model: LynxModel,
  previous: ModelTable,
  next: ModelTable
): LynxModel => {
  const retyped = retypedColumnsOf(previous, next);
  if (!retyped.size) return model;
  return model.tables.reduce((current, { id: ownerId }) => {
    const owner = current.tables.find((table) => table.id === ownerId);
    if (!owner) return current;
    const followed = followReferencedTypes(owner, next.id, retyped);
    return followed === owner
      ? current
      : propagateReferencedTypes(swapTable(current, followed), owner, followed);
  }, model);
};

export const replaceTable = (model: LynxModel, table: ModelTable): LynxModel => {
  const previous = model.tables.find((candidate) => candidate.id === table.id);
  const replaced = swapTable(model, table);
  return previous ? propagateReferencedTypes(replaced, previous, table) : replaced;
};

export const renameNewTable = (table: ModelTable, nextName: string): ModelTable => {
  const previousPrefix = `${table.name}_`;
  const follow = <Named extends { name: string }>(named: Named): Named =>
    named.name.startsWith(previousPrefix)
      ? { ...named, name: `${nextName}_${named.name.slice(previousPrefix.length)}` }
      : named;
  return {
    ...table,
    name: nextName,
    rules: table.rules.map(follow),
    checks: table.checks.map(follow),
    uniques: table.uniques.map(follow),
    indexes: table.indexes.map(follow),
    excludes: table.excludes.map(follow),
    triggers: table.triggers.map(follow),
    foreignKeys: table.foreignKeys.map(follow),
    primaryKey: table.primaryKey && follow(table.primaryKey),
  };
};

const renameInList = (names: string[], previousName: string, nextName: string) =>
  names.map((name) => (name === previousName ? nextName : name));

const findColumn = (model: LynxModel, tableId: string, columnId: string) => {
  const table = model.tables.find((candidate) => candidate.id === tableId);
  const column = table?.columns.find((candidate) => candidate.id === columnId);
  return table && column ? { table, column } : null;
};

const isNameSharedWithAnotherColumn = (table: ModelTable, column: ModelColumn) =>
  table.columns.some((candidate) => candidate.id !== column.id && candidate.name === column.name);

const replaceColumns = (model: LynxModel, tableId: string, columns: ModelColumn[]): LynxModel => ({
  ...model,
  tables: model.tables.map((table) => (table.id === tableId ? { ...table, columns } : table)),
});

const renameColumnReferences = (
  model: LynxModel,
  tableId: string,
  previousName: string,
  nextName: string
): LynxModel => ({
  ...model,
  tables: model.tables.map((table) => {
    const foreignKeys = table.foreignKeys.map((foreignKey) => ({
      ...foreignKey,
      columns:
        table.id === tableId
          ? renameInList(foreignKey.columns, previousName, nextName)
          : foreignKey.columns,
      referencedColumns:
        foreignKey.referencedTableId === tableId
          ? renameInList(foreignKey.referencedColumns, previousName, nextName)
          : foreignKey.referencedColumns,
    }));
    if (table.id !== tableId) return { ...table, foreignKeys };
    return {
      ...table,
      foreignKeys,
      primaryKey: table.primaryKey && {
        ...table.primaryKey,
        columns: renameInList(table.primaryKey.columns, previousName, nextName),
      },
      uniques: table.uniques.map((unique) => ({
        ...unique,
        columns: renameInList(unique.columns, previousName, nextName),
      })),
      indexes: table.indexes.map((index) => ({
        ...index,
        columns: renameInList(index.columns, previousName, nextName),
      })),
      triggers: table.triggers.map((trigger) => ({
        ...trigger,
        columns: renameInList(trigger.columns, previousName, nextName),
      })),
    };
  }),
});

export const renameColumn = (
  model: LynxModel,
  tableId: string,
  columnId: string,
  nextName: string
): LynxModel => {
  const found = findColumn(model, tableId, columnId);
  if (!found) return model;
  const { table, column } = found;
  const relinked = isNameSharedWithAnotherColumn(table, column)
    ? model
    : renameColumnReferences(model, tableId, column.name, nextName);
  return replaceColumns(
    relinked,
    tableId,
    table.columns.map((candidate) =>
      candidate.id === columnId ? { ...candidate, name: nextName } : candidate
    )
  );
};

const withoutName = (names: string[], removedName: string) =>
  names.filter((name) => name !== removedName);

const removeColumnReferences = (model: LynxModel, tableId: string, columnName: string): LynxModel => ({
  ...model,
  tables: model.tables.map((table) => {
    const foreignKeys = table.foreignKeys.filter(
      (foreignKey) =>
        !(table.id === tableId && foreignKey.columns.includes(columnName)) &&
        !(
          foreignKey.referencedTableId === tableId &&
          foreignKey.referencedColumns.includes(columnName)
        )
    );
    if (table.id !== tableId) return { ...table, foreignKeys };
    const primaryKeyColumns = table.primaryKey
      ? withoutName(table.primaryKey.columns, columnName)
      : [];
    return {
      ...table,
      foreignKeys,
      primaryKey:
        table.primaryKey && primaryKeyColumns.length
          ? { ...table.primaryKey, columns: primaryKeyColumns }
          : null,
      uniques: table.uniques
        .map((unique) => ({ ...unique, columns: withoutName(unique.columns, columnName) }))
        .filter((unique) => unique.columns.length > 0),
      indexes: table.indexes
        .map((index) => ({ ...index, columns: withoutName(index.columns, columnName) }))
        .filter((index) => index.columns.length > 0 || index.definition !== undefined),
      triggers: table.triggers.map((trigger) => ({
        ...trigger,
        columns: withoutName(trigger.columns, columnName),
      })),
    };
  }),
});

export const removeColumn = (model: LynxModel, tableId: string, columnId: string): LynxModel => {
  const found = findColumn(model, tableId, columnId);
  if (!found) return model;
  const { table, column } = found;
  const detached = isNameSharedWithAnotherColumn(table, column)
    ? model
    : removeColumnReferences(model, tableId, column.name);
  return replaceColumns(
    detached,
    tableId,
    table.columns.filter((candidate) => candidate.id !== columnId)
  );
};

const edgeKeyBelongsTo = (edgeKey: string, tableId: string) => edgeKey.startsWith(`${tableId}:`);

export const removeTable = (model: LynxModel, tableId: string): LynxModel => {
  const { [tableId]: _removedPosition, ...positions } = model.layout.positions;
  const keepEdges = <Value>(record: Record<string, Value>) =>
    Object.fromEntries(
      Object.entries(record).filter(([edgeKey]) => !edgeKeyBelongsTo(edgeKey, tableId))
    );
  return {
    ...model,
    tables: model.tables
      .filter((table) => table.id !== tableId)
      .map((table) => ({
        ...table,
        foreignKeys: table.foreignKeys.filter(
          (foreignKey) => foreignKey.referencedTableId !== tableId
        ),
      })),
    layout: {
      ...model.layout,
      positions,
      edges: keepEdges(model.layout.edges),
      anchors: keepEdges(model.layout.anchors),
    },
  };
};

export const duplicateTable = (
  model: LynxModel,
  tableId: string
): { model: LynxModel; table: ModelTable } | null => {
  const source = model.tables.find((table) => table.id === tableId);
  if (!source) return null;
  const name = uniqueName(
    `${source.name}_copy`,
    model.tables.map((table) => table.name)
  );
  const table: ModelTable = {
    ...structuredClone(source),
    name,
    id: generateId(),
    primaryKey: source.primaryKey
      ? { name: `${name}_pk`, columns: [...source.primaryKey.columns] }
      : null,
    rules: [],
    uniques: [],
    indexes: [],
    excludes: [],
    triggers: [],
    foreignKeys: [],
  };
  table.columns = table.columns.map((column) => ({ ...column, id: generateId() }));
  const sourcePosition = model.layout.positions[source.id];
  const positions = sourcePosition
    ? {
        ...model.layout.positions,
        [table.id]: { x: sourcePosition.x + 40, y: sourcePosition.y + 40 },
      }
    : model.layout.positions;
  return {
    table,
    model: { ...model, tables: [...model.tables, table], layout: { ...model.layout, positions } },
  };
};

export const addColumn = (model: LynxModel, tableId: string): LynxModel => {
  const table = model.tables.find((candidate) => candidate.id === tableId);
  return table
    ? replaceTable(model, {
        ...table,
        columns: [...table.columns, createColumn(table, model.dialect)],
      })
    : model;
};

export const removeForeignKey = (
  model: LynxModel,
  tableId: string,
  foreignKeyName: string
): LynxModel => {
  const table = model.tables.find((candidate) => candidate.id === tableId);
  if (!table) return model;
  return replaceTable(model, {
    ...table,
    foreignKeys: table.foreignKeys.filter((foreignKey) => foreignKey.name !== foreignKeyName),
  });
};

export const removeRelation = (
  model: LynxModel,
  tableId: string,
  foreignKeyName: string
): LynxModel => {
  const table = model.tables.find((candidate) => candidate.id === tableId);
  const removedForeignKey = table?.foreignKeys.find((foreignKey) => foreignKey.name === foreignKeyName);
  if (!table || !removedForeignKey) return model;
  const primaryKeyColumns = new Set(table.primaryKey?.columns ?? []);
  const isStillNeeded = (columnName: string) =>
    primaryKeyColumns.has(columnName) ||
    model.tables.some((otherTable) =>
      otherTable.foreignKeys.some((foreignKey) => {
        if (otherTable.id === tableId && foreignKey.name === foreignKeyName) return false;
        const usesColumn = otherTable.id === tableId && foreignKey.columns.includes(columnName);
        const referencesColumn =
          foreignKey.referencedTableId === tableId && foreignKey.referencedColumns.includes(columnName);
        return usesColumn || referencesColumn;
      })
    );
  return table.columns
    .filter((column) => removedForeignKey.columns.includes(column.name) && !isStillNeeded(column.name))
    .reduce(
      (current, column) => removeColumn(current, tableId, column.id),
      removeForeignKey(model, tableId, foreignKeyName)
    );
};
