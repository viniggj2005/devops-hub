import { useLynxModelerStore } from '../LynxModelerStore';
import { useTranslation } from '../../i18n/useTranslation';
import { withRecordedIds } from '../functions/ModelEditing';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ModelChange } from '../workspace/editor/EditorTypes';
import { useConfirmToast } from '../../shared/components/toasts/ConfirmToast';
import type { DraftSeed, LynxModel } from '../../../interfaces/LynxModelerInterfaces';

interface PendingChange {
  ids: string[];
  mutate: (model: LynxModel) => LynxModel;
}

const replay = (model: LynxModel, changes: PendingChange[]) =>
  changes.reduce(
    (current, change) => withRecordedIds(change.ids, () => change.mutate(current)),
    model
  );

export const useDiscardConfirm = (windowId: string) => {
  const confirmToast = useConfirmToast();
  const { dictionary } = useTranslation();
  const draftTexts = dictionary.lynxmodeler.draft;

  return useCallback(
    (dirty: boolean, discard?: () => void) => {
      const closeWindow = discard ?? (() => useLynxModelerStore.getState().closeWindow(windowId));
      if (!dirty) {
        closeWindow();
        return;
      }
      confirmToast({
        id: `lynxmodeler-discard-${windowId}`,
        title: draftTexts.discardTitle,
        message: draftTexts.discardMessage,
        onConfirm: closeWindow,
      });
    },
    [windowId, confirmToast, draftTexts]
  );
};

export const useWindowDraft = (windowId: string, seed?: DraftSeed) => {
  const confirmDiscard = useDiscardConfirm(windowId);
  const model = useLynxModelerStore((state) => state.model);
  const appliedSeeds = useRef(new Set(seed ? [seed.key] : []));
  const [changes, setChanges] = useState<PendingChange[]>(() =>
    seed ? [{ ids: seed.ids, mutate: seed.mutate }] : []
  );
  const dirty = changes.length > 0;

  useEffect(() => {
    if (!seed || appliedSeeds.current.has(seed.key)) return;
    appliedSeeds.current.add(seed.key);
    setChanges((current) => [...current, { ids: seed.ids, mutate: seed.mutate }]);
  }, [seed]);

  useEffect(() => {
    useLynxModelerStore.getState().setPendingDraft(windowId, dirty);
  }, [windowId, dirty]);

  useEffect(
    () => () => useLynxModelerStore.getState().setPendingDraft(windowId, false),
    [windowId]
  );

  const draft = useMemo(() => (model ? replay(model, changes) : null), [model, changes]);

  const change: ModelChange = useCallback(
    (mutate) => setChanges((current) => [...current, { ids: [], mutate }]),
    []
  );

  const addSeed = useCallback((addedSeed: DraftSeed) => {
    appliedSeeds.current.add(addedSeed.key);
    setChanges((current) => [...current, { ids: addedSeed.ids, mutate: addedSeed.mutate }]);
  }, []);

  const save = useCallback(() => {
    if (!changes.length) return;
    const pending = changes;
    useLynxModelerStore.getState().applyChange((current) => replay(current, pending));
    setChanges([]);
  }, [changes]);

  const close = useCallback(() => confirmDiscard(dirty), [confirmDiscard, dirty]);

  return { draft, dirty, change, addSeed, save, close };
};

export const createSeed = <Created>(
  base: LynxModel,
  build: (model: LynxModel) => { model: LynxModel; created: Created }
): { seed: DraftSeed; created: Created } => {
  const ids: string[] = [];
  const { created } = withRecordedIds(ids, () => build(base));
  return {
    created,
    seed: { ids, key: crypto.randomUUID(), mutate: (model) => build(model).model },
  };
};
