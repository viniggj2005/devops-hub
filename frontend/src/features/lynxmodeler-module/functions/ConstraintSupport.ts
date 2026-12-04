import type { LynxDialect, ModelColumn } from '../../../interfaces/LynxModelerInterfaces';

const identityBaseTypes: Record<LynxDialect, Set<string>> = {
  oracle: new Set(['int', 'float', 'number', 'decimal', 'integer', 'numeric', 'smallint']),
  mysql: new Set(['int', 'float', 'bigint', 'double', 'integer', 'tinyint', 'smallint', 'mediumint']),
  postgres: new Set(['int', 'int2', 'int4', 'int8', 'serial', 'bigint', 'integer', 'smallint', 'bigserial', 'smallserial']),
};

export const supportsIdentity = (dialect: LynxDialect, column: Pick<ModelColumn, 'dataType' | 'dimensions'>) => {
  const [baseType] = column.dataType.trim().toLowerCase().split(/\s+/);
  if (!baseType) return true;
  return !column.dimensions && identityBaseTypes[dialect].has(baseType);
};

export const excludeMethods = ['gist', 'spgist', 'btree', 'hash'];

export const excludeOperators = ['=', '&&', '<>', '@>', '<@', '-|-'];

export const supportsMatch = (dialect: LynxDialect) => dialect === 'postgres';

export const supportsExcludes = (dialect: LynxDialect) => dialect === 'postgres';

export const supportsDeferrable = (dialect: LynxDialect) => dialect !== 'mysql';

export const supportsConstraintComments = (dialect: LynxDialect) => dialect === 'postgres';
