import { getToken } from '../../../contexts/AuthContext';
import { registerModuleHandoff } from '../../appFrame/ModuleHandoff';
import { detachModuleApi } from '../../appFrame/services/WindowService';
import { useLynxModelerStore, type PendingModelFile, type TransferredSession } from '../LynxModelerStore';

interface LynxModelerHandoff {
  file?: PendingModelFile;
  session?: TransferredSession;
}

const captureSession = () => {
  const { model, dirty, filePath, savedModel, schemaFilter } = useLynxModelerStore.getState();
  if (!model) return '';
  const handoff: LynxModelerHandoff = {
    session: { model, dirty, filePath, savedModel, schemaFilter },
  };
  return JSON.stringify(handoff);
};

const adoptHandoff = (payload: string) => {
  const handoff = JSON.parse(payload) as LynxModelerHandoff;
  const store = useLynxModelerStore.getState();
  if (handoff.session) store.adoptSession(handoff.session);
  else if (handoff.file) store.queueFile(handoff.file);
};

export async function openModelFileInNewWindow(file: PendingModelFile) {
  const token = getToken();
  if (!token) return;
  const handoff: LynxModelerHandoff = { file: { kind: file.kind, path: file.path } };
  await detachModuleApi(token, 'lynxmodeler', JSON.stringify(handoff));
}

registerModuleHandoff('lynxmodeler', {
  adopt: adoptHandoff,
  capture: captureSession,
  release: () => useLynxModelerStore.getState().reset(),
});
