import { generateId, uniqueName, defaultSchemaOf } from './ModelEditing';
import type {
  LynxModel,
  UserType,
  LynxDialect,
  UserTypeKind,
} from '../../../interfaces/LynxModelerInterfaces';

export const supportedTypeKinds: Record<LynxDialect, UserTypeKind[]> = {
  mysql: ['enum'],
  oracle: ['composite'],
  postgres: ['enum', 'composite', 'domain'],
};

const baseNames: Record<UserTypeKind, string> = {
  enum: 'new_enum',
  domain: 'new_domain',
  composite: 'new_type',
};

export const typeReferenceOf = (
  userType: Pick<UserType, 'name' | 'schema'>,
  dialect: LynxDialect
) =>
  userType.schema && userType.schema !== defaultSchemaOf(dialect)
    ? `${userType.schema}.${userType.name}`
    : userType.name;

export const typeMatches = (dataType: string, userType: Pick<UserType, 'name' | 'schema'>) => {
  const normalized = dataType.trim().toLowerCase();
  const typeName = userType.name.toLowerCase();
  return (
    normalized === typeName ||
    (Boolean(userType.schema) && normalized === `${userType.schema.toLowerCase()}.${typeName}`)
  );
};

const textType = (dialect: LynxDialect) =>
  dialect === 'oracle' ? { dataType: 'VARCHAR2', length: 255 } : { dataType: 'text', length: null };

export const createUserType = (
  model: LynxModel,
  kind: UserTypeKind
): { model: LynxModel; userType: UserType } => {
  const takenNames = [
    ...model.types.map((userType) => userType.name),
    ...model.tables.map((table) => table.name),
  ];
  const { dataType, length } = textType(model.dialect);
  const userType: UserType = {
    kind,
    id: generateId(),
    name: uniqueName(baseNames[kind], takenNames),
    schema: defaultSchemaOf(model.dialect),
    values: kind === 'enum' ? ['value_1'] : [],
    notNull: false,
    attributes: kind === 'composite' ? [{ id: generateId(), name: 'field', dataType, length }] : [],
    ...(kind === 'domain'
      ? { baseType: model.dialect === 'oracle' ? 'VARCHAR2' : 'varchar', length: 255 }
      : {}),
  };
  return { userType, model: { ...model, types: [...model.types, userType] } };
};

export const typeUsage = (model: LynxModel, userType: UserType) =>
  model.tables.flatMap((table) =>
    table.columns
      .filter((column) => typeMatches(column.dataType, userType))
      .map((column) => `${table.name}.${column.name}`)
  );

export const updateUserType = (
  model: LynxModel,
  typeId: string,
  mutator: (userType: UserType) => UserType
): LynxModel => {
  const previous = model.types.find((userType) => userType.id === typeId);
  if (!previous) return model;
  const next = mutator(previous);
  const types = model.types.map((userType) => (userType.id === typeId ? next : userType));
  if (previous.name === next.name && previous.schema === next.schema) return { ...model, types };
  const reference = typeReferenceOf(next, model.dialect);
  const retarget = <Item extends { dataType: string }>(item: Item) =>
    typeMatches(item.dataType, previous) ? { ...item, dataType: reference } : item;
  return {
    ...model,
    types: types.map((userType) => ({
      ...userType,
      attributes: userType.attributes.map(retarget),
    })),
    tables: model.tables.map((table) => ({ ...table, columns: table.columns.map(retarget) })),
  };
};

export const removeUserType = (model: LynxModel, typeId: string): LynxModel => ({
  ...model,
  types: model.types.filter((userType) => userType.id !== typeId),
});
