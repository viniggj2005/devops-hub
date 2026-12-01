import type { LynxDialect } from '../../../interfaces/LynxModelerInterfaces';

export const excludeMethods = ['gist', 'spgist', 'btree', 'hash'];

export const excludeOperators = ['=', '&&', '<>', '@>', '<@', '-|-'];

export const supportsMatch = (dialect: LynxDialect) => dialect === 'postgres';

export const supportsExcludes = (dialect: LynxDialect) => dialect === 'postgres';

export const supportsDeferrable = (dialect: LynxDialect) => dialect !== 'mysql';

export const supportsConstraintComments = (dialect: LynxDialect) => dialect === 'postgres';
