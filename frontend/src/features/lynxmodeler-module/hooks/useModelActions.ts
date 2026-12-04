import toast from 'react-hot-toast';
import { useCallback, useMemo } from 'react';
import { useUnsavedGuard } from './useUnsavedGuard';
import { useAuth } from '../../../contexts/AuthContext';
import { useTranslation } from '../../i18n/useTranslation';
import { errorMessage } from '../../shared/functions/ErrorMessage';
import { openModelFileInNewWindow } from '../functions/ModelHandoff';
import { useLynxModelerStore, type PendingModelFile } from '../LynxModelerStore';
import type { LynxDialect, DatabaseTarget } from '../../../interfaces/LynxModelerInterfaces';

export const useModelActions = () => {
  const { token } = useAuth();
  const guard = useUnsavedGuard();
  const { dictionary, formatMessage } = useTranslation();
  const workspaceTexts = dictionary.lynxmodeler.workspace;

  const runWithToast = useCallback(
    async (template: string, action: () => Promise<unknown>) => {
      try {
        await action();
      } catch (error) {
        toast.error(formatMessage(template, { error: errorMessage(error) }));
      }
    },
    [formatMessage]
  );

  const save = useCallback(
    async (saveAs = false) => {
      if (!token) return;
      await runWithToast(workspaceTexts.saveFailed, async () => {
        const path = await useLynxModelerStore.getState().saveModel(token, saveAs);
        if (path) toast.success(formatMessage(workspaceTexts.saved, { path }));
      });
    },
    [token, runWithToast, formatMessage, workspaceTexts]
  );

  return useMemo(
    () => ({
      save,
      newModel: (name: string, dialect: LynxDialect) =>
        guard(() => useLynxModelerStore.getState().newModel(name, dialect)),
      openModel: () =>
        guard(() =>
          runWithToast(workspaceTexts.openFailed, () =>
            useLynxModelerStore.getState().openModel(token ?? '')
          )
        ),
      openRecent: (path: string) =>
        guard(() =>
          runWithToast(workspaceTexts.openFailed, () =>
            useLynxModelerStore.getState().openRecent(token ?? '', path)
          )
        ),
      importPgModeler: () =>
        guard(() =>
          runWithToast(workspaceTexts.importFailed, () =>
            useLynxModelerStore.getState().importPgModeler(token ?? '')
          )
        ),
      openModelFile: (file: PendingModelFile) =>
        guard(() =>
          runWithToast(
            file.kind === 'dbm' ? workspaceTexts.importFailed : workspaceTexts.openFailed,
            () => useLynxModelerStore.getState().openModelFile(token ?? '', file)
          )
        ),
      openInNewWindow: (file: PendingModelFile) =>
        runWithToast(workspaceTexts.openFailed, () => openModelFileInNewWindow(file)),
      importFromDatabase: (target: DatabaseTarget) =>
        guard(() =>
          runWithToast(workspaceTexts.importFailed, async () => {
            const loadingId = toast.loading(dictionary.lynxmodeler.database.importing);
            try {
              await useLynxModelerStore.getState().importFromDatabase(token ?? '', target);
            } finally {
              toast.dismiss(loadingId);
            }
          })
        ),
      createModelInFolder: (name: string, dialect: LynxDialect, folder: string) =>
        guard(() =>
          runWithToast(workspaceTexts.saveFailed, async () => {
            const path = await useLynxModelerStore
              .getState()
              .createModelInFolder(token ?? '', name, dialect, folder);
            toast.success(formatMessage(workspaceTexts.saved, { path }));
          })
        ),
      closeModel: () => guard(() => useLynxModelerStore.getState().closeModel()),
    }),
    [guard, runWithToast, save, token, workspaceTexts, formatMessage, dictionary]
  );
};
