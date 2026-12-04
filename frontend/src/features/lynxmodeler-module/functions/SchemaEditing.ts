import { defaultSchemaOf } from './ModelEditing';
import type { LynxModel, ModelTable } from '../../../interfaces/LynxModelerInterfaces';

export const schemaNamesOf = (model: LynxModel) => {
  const defaultSchema = defaultSchemaOf(model.dialect);
  const names = new Set<string>([
    ...model.schemas,
    ...model.types.map((userType) => userType.schema),
    ...model.tables.map((table) => table.schema),
    ...model.sequences.map((sequence) => sequence.schema),
  ]);
  names.delete('');
  names.delete(defaultSchema);
  const sorted = [...names].sort((first, second) => first.localeCompare(second));
  return defaultSchema ? [defaultSchema, ...sorted] : sorted;
};

export const visibleSchemaOf = (model: LynxModel, schemaFilter: string | null) =>
  model.dialect === 'postgres' && schemaFilter && schemaNamesOf(model).includes(schemaFilter)
    ? schemaFilter
    : null;

export const tablesInSchema = (tables: ModelTable[], schema: string | null) =>
  schema ? tables.filter((table) => table.schema === schema) : tables;

export const schemaUsage =(model: LynxModel, schema: string) =>
  model.tables.filter((table) => table.schema === schema).length +
  model.types.filter((userType) => userType.schema === schema).length +
  model.sequences.filter((sequence) => sequence.schema === schema).length;

export const addSchema = (model: LynxModel, schema: string): LynxModel => {
  const name = schema.trim();
  if (
    !name ||
    schemaNamesOf(model).some((existing) => existing.toLowerCase() === name.toLowerCase())
  )
    return model;
  return { ...model, schemas: [...model.schemas, name] };
};

export const renameSchema = (
  model: LynxModel,
  previousName: string,
  nextName: string
): LynxModel => {
  const name = nextName.trim();
  if (!name || name === previousName) return model;
  const renamed = <Item extends { schema: string }>(item: Item) =>
    item.schema === previousName ? { ...item, schema: name } : item;
  const qualifiedPrefix = `${previousName.toLowerCase()}.`;
  const retarget = <Item extends { dataType: string }>(item: Item) =>
    item.dataType.toLowerCase().startsWith(qualifiedPrefix)
      ? { ...item, dataType: `${name}.${item.dataType.slice(qualifiedPrefix.length)}` }
      : item;
  return {
    ...model,
    schemas: [
      ...model.schemas.filter((schema) => schema !== previousName && schema !== name),
      name,
    ],
    sequences: model.sequences.map(renamed),
    types: model.types.map((userType) => ({
      ...renamed(userType),
      attributes: userType.attributes.map(retarget),
    })),
    tables: model.tables.map((table) => ({
      ...renamed(table),
      columns: table.columns.map(retarget),
    })),
  };
};

export const removeSchema = (model: LynxModel, schema: string): LynxModel =>
  schemaUsage(model, schema) > 0
    ? model
    : { ...model, schemas: model.schemas.filter((candidate) => candidate !== schema) };
