import { useCallback } from 'react';
import { useLynxModelerStore } from '../LynxModelerStore';
import { useTranslation } from '../../i18n/useTranslation';
import { useConfirmToast } from '../../shared/components/toasts/ConfirmToast';

export const useUnsavedGuard = () => {
  const confirmToast = useConfirmToast();
  const { dictionary, formatMessage } = useTranslation();
  const workspaceTexts = dictionary.lynxmodeler.workspace;
  const draftTexts = dictionary.lynxmodeler.draft;

  return useCallback(
    (action: () => void | Promise<void>) => {
      const { model, dirty, pendingDrafts } = useLynxModelerStore.getState();
      const hasDrafts = pendingDrafts.length > 0;
      if (!model || (!dirty && !hasDrafts)) {
        void action();
        return;
      }
      confirmToast({
        id: 'lynxmodeler-discard',
        title: workspaceTexts.discardTitle,
        message: dirty
          ? formatMessage(workspaceTexts.discardMessage, { name: model.name })
          : formatMessage(draftTexts.pendingWindowsMessage, { count: pendingDrafts.length }),
        onConfirm: action,
      });
    },
    [confirmToast, formatMessage, workspaceTexts, draftTexts]
  );
};
