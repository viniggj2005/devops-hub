import { formatMessage, type AppLanguage, type Dictionary } from '../../i18n/Languages';
import type { LynxDialect, DataDictionaryLabels } from '../../../interfaces/LynxModelerInterfaces';

export const dataDictionaryLabels = (
  dictionary: Dictionary,
  language: AppLanguage,
  dialect: LynxDialect
): DataDictionaryLabels => {
  const texts = dictionary.lynxmodeler.dataDictionary;
  const date = new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date()
  );
  return {
    ...texts,
    language,
    dialectName: dictionary.lynxmodeler.dialects[dialect],
    generatedAt: formatMessage(texts.generatedAt, { date }),
  };
};
