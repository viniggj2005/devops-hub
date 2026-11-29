import toast from 'react-hot-toast';
import { useCallback } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { useTranslation } from '../../i18n/useTranslation';
import { errorMessage } from '../../shared/functions/ErrorMessage';
import { LynxModelerServices } from '../services/LynxModelerServices';
import { useConfirmToast } from '../../shared/components/toasts/ConfirmToast';
import type { ApplyResult, DatabaseTarget } from '../../../interfaces/LynxModelerInterfaces';

export const useDatabaseApply = () => {
  const { token } = useAuth();
  const confirmToast = useConfirmToast();
  const { dictionary, formatMessage } = useTranslation();
  const databaseTexts = dictionary.lynxmodeler.database;

  return useCallback(
    (target: DatabaseTarget, sql: string, onResult: (result: ApplyResult | null) => void) =>
      confirmToast({
        id: 'lynxmodeler-apply-database',
        title: databaseTexts.applyTitle,
        message: formatMessage(databaseTexts.applyMessage, { database: target.database }),
        onConfirm: async () => {
          if (!token) return;
          try {
            const result = await LynxModelerServices.applyToDatabase(token, target, sql);
            if (result.error) {
              toast.error(formatMessage(databaseTexts.applyFailed, { error: result.error }));
            } else {
              toast.success(
                formatMessage(databaseTexts.applied, {
                  count: result.executed,
                  database: target.database,
                })
              );
            }
            onResult(result);
          } catch (applyError) {
            toast.error(
              formatMessage(databaseTexts.applyFailed, { error: errorMessage(applyError) })
            );
            onResult(null);
          }
        },
      }),
    [token, confirmToast, formatMessage, databaseTexts]
  );
};
