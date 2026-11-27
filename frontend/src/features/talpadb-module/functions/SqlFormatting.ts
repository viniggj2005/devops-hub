import { format, type FormatOptionsWithLanguage, type ParamTypes } from 'sql-formatter';
import type { DatabaseEngine } from '../../../interfaces/TalpadbInterfaces';

interface EngineFormatting {
  language: FormatOptionsWithLanguage['language'];
  paramTypes?: ParamTypes;
}

const engineFormatting: Record<DatabaseEngine, EngineFormatting> = {
  mysql: { language: 'mysql' },
  postgres: { language: 'postgresql' },
  oracle: { language: 'plsql', paramTypes: { numbered: [':', '$'], named: [':'] } },
  sqlite: { language: 'sqlite', paramTypes: { positional: true, numbered: ['?', '$'], named: [':', '@', '$'] } },
};

export const formatSql = (sqlText: string, engine: DatabaseEngine) => {
  const { language, paramTypes } = engineFormatting[engine];
  return format(sqlText, { language, paramTypes, tabWidth: 2, keywordCase: 'preserve' });
};
