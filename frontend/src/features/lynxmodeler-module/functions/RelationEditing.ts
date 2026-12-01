import { generateId, uniqueName, replaceTable, constraintNames } from './ModelEditing';
import type {
  LynxModel,
  ModelTable,
  ModelColumn,
  RelationKind,
  ModelForeignKey,
} from '../../../interfaces/LynxModelerInterfaces';

const serialBaseTypes: Record<string, string> = {
  serial: 'integer',
  bigserial: 'bigint',
  smallserial: 'smallint',
};

const JUNCTION_OFFSET = { x: 0, y: 140 };

export interface RelationDraft {
  kind: RelationKind;
  name: string;
  notNull: boolean;
  onDelete: string;
  onUpdate: string;
  createIndex: boolean;
  sourceTableId: string;
  targetTableId: string;
}

export interface RelationSummary {
  foreignKeys: string[];
  createdTable: string | null;
  createdColumns: string[];
  createdTableId: string | null;
}

export interface RelationResult {
  model: LynxModel;
  summary: RelationSummary;
}

const referencedKeyColumns = (table: ModelTable) =>
  table.primaryKey?.columns.length
    ? table.primaryKey.columns
    : table.columns.slice(0, 1).map((column) => column.name);

const tableById = (model: LynxModel, tableId: string) =>
  model.tables.find((table) => table.id === tableId);

export const defaultRelationName = (
  model: LynxModel,
  draft: Pick<RelationDraft, 'kind' | 'sourceTableId' | 'targetTableId'>
) => {
  const source = tableById(model, draft.sourceTableId);
  const target = tableById(model, draft.targetTableId);
  if (!source || !target) return '';
  if (draft.kind === 'manyToMany')
    return uniqueName(
      `${source.name}_${target.name}`,
      model.tables.map((table) => table.name)
    );
  return uniqueName(`${source.name}_${target.name}_fk`, constraintNames(model));
};

const linkColumns = (
  owner: ModelTable,
  referenced: ModelTable,
  notNull: boolean,
  reuseExisting: boolean
) => {
  const createdColumns: ModelColumn[] = [];
  const takenNames = owner.columns.map((column) => column.name);
  const referencedColumns = referencedKeyColumns(referenced);
  const columns = referencedColumns.map((referencedName) => {
    const sourceColumn = referenced.columns.find((column) => column.name === referencedName);
    const preferredName = `${referenced.name}_${referencedName}`;
    const reusable =
      reuseExisting && owner.id !== referenced.id && takenNames.includes(preferredName);
    if (reusable || !sourceColumn) return preferredName;
    const columnName = uniqueName(preferredName, takenNames);
    takenNames.push(columnName);
    createdColumns.push({
      id: generateId(),
      name: columnName,
      notNull,
      identity: false,
      scale: sourceColumn.scale,
      length: sourceColumn.length,
      dimensions: sourceColumn.dimensions,
      dataType: serialBaseTypes[sourceColumn.dataType.toLowerCase()] ?? sourceColumn.dataType,
    });
    return columnName;
  });
  return { columns, referencedColumns, createdColumns };
};

const linkTables = (
  model: LynxModel,
  ownerId: string,
  referencedId: string,
  draft: RelationDraft,
  foreignKeyName: string,
  reuseExisting = true
) => {
  const owner = tableById(model, ownerId);
  const referenced = tableById(model, referencedId);
  if (!owner || !referenced) return null;
  const { columns, referencedColumns, createdColumns } = linkColumns(
    owner,
    referenced,
    draft.notNull,
    reuseExisting
  );
  const foreignKey: ModelForeignKey = {
    columns,
    referencedColumns,
    name: foreignKeyName,
    label: { x: 0, y: 0 },
    onDelete: draft.onDelete,
    onUpdate: draft.onUpdate,
    referencedTableId: referenced.id,
  };
  const takenNames = constraintNames(model);
  const nextTable: ModelTable = {
    ...owner,
    columns: [...owner.columns, ...createdColumns],
    foreignKeys: [...owner.foreignKeys, foreignKey],
  };
  if (draft.kind === 'oneToOne') {
    nextTable.uniques = [
      ...owner.uniques,
      { name: uniqueName(`${owner.name}_${referenced.name}_uq`, takenNames), columns },
    ];
  } else if (draft.kind === 'oneToMany' && draft.createIndex) {
    nextTable.indexes = [
      ...owner.indexes,
      {
        name: uniqueName(`${owner.name}_${referenced.name}_idx`, takenNames),
        unique: false,
        columns,
      },
    ];
  }
  return {
    model: replaceTable(model, nextTable),
    createdColumns: createdColumns.map((column) => `${owner.name}.${column.name}`),
  };
};

const junctionPosition = (model: LynxModel, firstId: string, secondId: string) => {
  const first = model.layout.positions[firstId];
  const second = model.layout.positions[secondId];
  if (!first || !second) return null;
  return {
    x: Math.round((first.x + second.x) / 2 + JUNCTION_OFFSET.x),
    y: Math.round((first.y + second.y) / 2 + JUNCTION_OFFSET.y),
  };
};

const createJunctionTable = (model: LynxModel, draft: RelationDraft): RelationResult | null => {
  const first = tableById(model, draft.sourceTableId);
  const second = tableById(model, draft.targetTableId);
  if (!first || !second) return null;
  const name = draft.name.trim() || defaultRelationName(model, draft);
  const junction: ModelTable = {
    name,
    id: generateId(),
    schema: first.schema,
    rules: [],
    checks: [],
    columns: [],
    indexes: [],
    uniques: [],
    excludes: [],
    triggers: [],
    foreignKeys: [],
    primaryKey: null,
  };
  const position = junctionPosition(model, first.id, second.id);
  let nextModel: LynxModel = {
    ...model,
    tables: [...model.tables, junction],
    layout: position
      ? { ...model.layout, positions: { ...model.layout.positions, [junction.id]: position } }
      : model.layout,
  };
  const linkDraft: RelationDraft = {
    ...draft,
    kind: 'oneToMany',
    notNull: true,
    createIndex: false,
  };
  const foreignKeys: string[] = [];
  const createdColumns: string[] = [];
  for (const referenced of [first, second]) {
    const foreignKeyName = uniqueName(`${name}_${referenced.name}_fk`, constraintNames(nextModel));
    const linked = linkTables(
      nextModel,
      junction.id,
      referenced.id,
      linkDraft,
      foreignKeyName,
      false
    );
    if (!linked) return null;
    nextModel = linked.model;
    foreignKeys.push(foreignKeyName);
    createdColumns.push(...linked.createdColumns);
  }
  const createdJunction = tableById(nextModel, junction.id);
  if (!createdJunction) return null;
  nextModel = replaceTable(nextModel, {
    ...createdJunction,
    primaryKey: {
      name: uniqueName(`${name}_pk`, constraintNames(nextModel)),
      columns: createdJunction.columns.map((column) => column.name),
    },
  });
  return {
    model: nextModel,
    summary: { foreignKeys, createdColumns, createdTable: name, createdTableId: junction.id },
  };
};

export interface ForeignKeyDraft {
  unique: boolean;
  indexed: boolean;
  required: boolean;
  foreignKey: ModelForeignKey;
}

const sameColumns = (first: string[], second: string[]) =>
  first.length > 0 &&
  first.length === second.length &&
  first.every((name, position) => name.toLowerCase() === second[position].toLowerCase());

export const isUniqueOn = (table: ModelTable, columns: string[]) =>
  sameColumns(table.primaryKey?.columns ?? [], columns) ||
  table.uniques.some((unique) => sameColumns(unique.columns, columns));

export const isIndexedOn = (table: ModelTable, columns: string[]) =>
  table.indexes.some((index) => sameColumns(index.columns, columns));

export const foreignKeyDraftOf = (
  table: ModelTable,
  foreignKey: ModelForeignKey
): ForeignKeyDraft => ({
  foreignKey,
  unique: isUniqueOn(table, foreignKey.columns),
  indexed: isIndexedOn(table, foreignKey.columns),
  required:
    foreignKey.columns.length > 0 &&
    foreignKey.columns.every(
      (name) => table.columns.find((column) => column.name === name)?.notNull ?? false
    ),
});

export const applyForeignKeyDraft = (
  model: LynxModel,
  tableId: string,
  originalName: string,
  draft: ForeignKeyDraft
): LynxModel => {
  const table = tableById(model, tableId);
  const original = table?.foreignKeys.find((foreignKey) => foreignKey.name === originalName);
  if (!table || !original) return model;
  const referenced = tableById(model, draft.foreignKey.referencedTableId);
  const columns = draft.foreignKey.columns;
  const previousColumns = original.columns;
  const takenNames = constraintNames(model).filter((name) => name !== originalName);
  const matchesFormer = (candidate: string[]) =>
    sameColumns(candidate, columns) || sameColumns(candidate, previousColumns);
  let uniques = table.uniques;
  if (!draft.unique) uniques = uniques.filter((unique) => !matchesFormer(unique.columns));
  else if (!isUniqueOn({ ...table, uniques }, columns))
    uniques = [
      ...uniques,
      {
        columns,
        name: uniqueName(`${table.name}_${referenced?.name ?? 'ref'}_uq`, takenNames),
      },
    ];
  let indexes = table.indexes;
  if (!draft.indexed)
    indexes = indexes.filter((index) => index.unique || !matchesFormer(index.columns));
  else if (!isIndexedOn({ ...table, indexes }, columns))
    indexes = [
      ...indexes,
      {
        columns,
        unique: false,
        name: uniqueName(`${table.name}_${referenced?.name ?? 'ref'}_idx`, takenNames),
      },
    ];
  return replaceTable(model, {
    ...table,
    indexes,
    uniques,
    columns: table.columns.map((column) =>
      columns.includes(column.name) ? { ...column, notNull: draft.required } : column
    ),
    foreignKeys: table.foreignKeys.map((foreignKey) =>
      foreignKey.name === originalName ? draft.foreignKey : foreignKey
    ),
  });
};

export const createRelation = (model: LynxModel, draft: RelationDraft): RelationResult | null => {
  if (draft.kind === 'manyToMany') return createJunctionTable(model, draft);
  const foreignKeyName = draft.name.trim() || defaultRelationName(model, draft);
  const linked = linkTables(model, draft.sourceTableId, draft.targetTableId, draft, foreignKeyName);
  if (!linked) return null;
  return {
    model: linked.model,
    summary: {
      foreignKeys: [foreignKeyName],
      createdTable: null,
      createdTableId: null,
      createdColumns: linked.createdColumns,
    },
  };
};
