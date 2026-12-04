import { create } from 'zustand';
import { createEmptyModel } from './functions/ModelEditing';
import { LynxModelerServices } from './services/LynxModelerServices';
import type {
  LynxView,
  ModelFile,
  LynxModel,
  ModelIssue,
  LynxDialect,
  ModelFolder,
  ModelLayout,
  RecentModel,
  EditorWindow,
  LinkingState,
  RelationKind,
  ImportResult,
  DatabaseTarget,
  DataTypeOption,
  EditorWindowContent,
} from '../../interfaces/LynxModelerInterfaces';

const directoryOf = (path: string) => path.replace(/[\\/][^\\/]*$/, '');

const HISTORY_LIMIT = 100;
const COALESCE_WINDOW_MS = 1200;

export type PendingModelFile = Pick<ModelFile, 'kind' | 'path'>;

export interface TransferredSession {
  dirty: boolean;
  model: LynxModel;
  filePath: string | null;
  savedModel: LynxModel | null;
  schemaFilter?: string | null;
}

interface LastChange {
  key: string;
  at: number;
}

interface LynxModelerState {
  dirty: boolean;
  view: LynxView;
  sessionId: number;
  past: LynxModel[];
  future: LynxModel[];
  model: LynxModel | null;
  windowLayer: number;
  filePath: string | null;
  recents: RecentModel[];
  folders: ModelFolder[];
  linking: LinkingState | null;
  windows: EditorWindow[];
  pendingDrafts: string[];
  schemaFilter: string | null;
  savedModel: LynxModel | null;
  lastChange: LastChange | null;
  selectedTableId: string | null;
  importIssues: ModelIssue[] | null;
  pendingFile: PendingModelFile | null;
  typeCatalogs: Partial<Record<LynxDialect, DataTypeOption[]>>;
  undo: () => void;
  redo: () => void;
  reset: () => void;
  cancelLinking: () => void;
  startLinking: (sourceTableId: string, kind: RelationKind) => void;
  loadFolders: (token: string) => Promise<void>;
  addFolder: (token: string) => Promise<boolean>;
  removeFolder: (token: string, folderId: number) => Promise<void>;
  locateFolder: (token: string, folderId: number) => Promise<boolean>;
  openModelFile: (token: string, file: PendingModelFile) => Promise<void>;
  queueFile: (file: PendingModelFile | null) => void;
  adoptSession: (session: TransferredSession) => void;
  importFromDatabase: (token: string, target: DatabaseTarget) => Promise<void>;
  createModelInFolder: (
    token: string,
    name: string,
    dialect: LynxDialect,
    folder: string
  ) => Promise<string>;
  closeModel: () => void;
  setView: (view: LynxView) => void;
  closeWindow: (windowId: string) => void;
  setPendingDraft: (windowId: string, pending: boolean) => void;
  focusWindow: (windowId: string) => void;
  openWindow: (content: EditorWindowContent) => void;
  dismissImportIssues: () => void;
  selectTable: (tableId: string | null) => void;
  setSchemaFilter: (schema: string | null) => void;
  updateLayout: (layout: ModelLayout) => void;
  newModel: (name: string, dialect: LynxDialect) => void;
  loadRecents: (token: string) => Promise<void>;
  openModel: (token: string) => Promise<boolean>;
  importPgModeler: (token: string) => Promise<boolean>;
  openRecent: (token: string, path: string) => Promise<void>;
  removeRecent: (token: string, recentId: number) => Promise<void>;
  loadTypeCatalog: (token: string, dialect: LynxDialect) => Promise<void>;
  saveModel: (token: string, saveAs?: boolean) => Promise<string | null>;
  applyChange: (change: (model: LynxModel) => LynxModel, coalesceKey?: string) => void;
}

const initialState = {
  past: [],
  future: [],
  recents: [],
  folders: [],
  windows: [],
  model: null,
  linking: null,
  pendingDrafts: [],
  windowLayer: 0,
  savedModel: null,
  dirty: false,
  sessionId: 0,
  filePath: null,
  typeCatalogs: {},
  lastChange: null,
  importIssues: null,
  pendingFile: null,
  schemaFilter: null,
  selectedTableId: null,
  view: 'home' as LynxView,
};

export const useLynxModelerStore = create<LynxModelerState>((set, get) => {
  const startSession = (
    model: LynxModel,
    filePath: string | null,
    dirty: boolean,
    importIssues: ModelIssue[] | null = null,
    baseline: LynxModel | null = model
  ) =>
    set((state) => ({
      model,
      dirty,
      filePath,
      past: [],
      windows: [],
      linking: null,
      pendingDrafts: [],
      savedModel: baseline,
      future: [],
      importIssues,
      lastChange: null,
      schemaFilter: null,
      view: 'workspace',
      selectedTableId: null,
      sessionId: state.sessionId + 1,
    }));

  return {
    ...initialState,

    reset: () => set(initialState),

    setView: (view) => set({ view }),

    selectTable: (selectedTableId) => set({ selectedTableId }),

    setSchemaFilter: (schemaFilter) =>
      set((state) => {
        const selectedTable = state.model?.tables.find(
          (table) => table.id === state.selectedTableId
        );
        const keepSelection = !schemaFilter || selectedTable?.schema === schemaFilter;
        return { schemaFilter, selectedTableId: keepSelection ? state.selectedTableId : null };
      }),

    startLinking: (sourceTableId, kind) => set({ linking: { sourceTableId, kind } }),

    cancelLinking: () => set({ linking: null }),

    loadFolders: async (token) =>
      set({ folders: await LynxModelerServices.listModelFolders(token) }),

    addFolder: async (token) => {
      const added = await LynxModelerServices.addModelFolder(token);
      if (!added) return false;
      set((state) => ({
        folders: [...state.folders.filter((folder) => folder.id !== added.id), added],
      }));
      return true;
    },

    removeFolder: async (token, folderId) => {
      await LynxModelerServices.removeModelFolder(token, folderId);
      set((state) => ({ folders: state.folders.filter((folder) => folder.id !== folderId) }));
    },

    locateFolder: async (token, folderId) => {
      const located = await LynxModelerServices.locateModelFolder(token, folderId);
      if (!located) return false;
      set((state) => ({
        folders: state.folders.map((folder) => (folder.id === folderId ? located : folder)),
      }));
      get()
        .loadRecents(token)
        .catch(() => undefined);
      return true;
    },

    queueFile: (pendingFile) => set({ pendingFile }),

    adoptSession: (session) => {
      startSession(session.model, session.filePath, session.dirty, null, session.savedModel);
      set({ schemaFilter: session.schemaFilter ?? null });
    },

    openModelFile: async (token, file) => {
      if (file.kind === 'lynx') {
        await get().openRecent(token, file.path);
        return;
      }
      const result = await LynxModelerServices.importPgModelerPath(token, file.path);
      startSession(result.model, file.path, false, result.issues.length ? result.issues : null);
    },

    importFromDatabase: async (token, target) => {
      const result = await LynxModelerServices.importFromDatabase(token, target);
      startSession(result.model, null, true, result.issues.length ? result.issues : null);
    },

    createModelInFolder: async (token, name, dialect, folder) => {
      const model = createEmptyModel(name, dialect);
      const path = await LynxModelerServices.createModelInFolder(token, folder, model);
      startSession(model, path, false);
      get()
        .loadFolders(token)
        .catch(() => undefined);
      return path;
    },

    dismissImportIssues: () => set({ importIssues: null }),

    newModel: (name, dialect) => startSession(createEmptyModel(name, dialect), null, true),

    openWindow: (content) =>
      set((state) => {
        const layer = state.windowLayer + 1;
        const existing = state.windows.some((editorWindow) => editorWindow.id === content.id);
        const windows = existing
          ? state.windows.map((editorWindow) =>
              editorWindow.id === content.id ? { ...content, layer } : editorWindow
            )
          : [...state.windows, { ...content, layer }];
        return { windows, windowLayer: layer };
      }),

    focusWindow: (windowId) =>
      set((state) => {
        const target = state.windows.find((editorWindow) => editorWindow.id === windowId);
        if (!target || target.layer === state.windowLayer) return state;
        const layer = state.windowLayer + 1;
        return {
          windowLayer: layer,
          windows: state.windows.map((editorWindow) =>
            editorWindow.id === windowId ? { ...editorWindow, layer } : editorWindow
          ),
        };
      }),

    closeWindow: (windowId) =>
      set((state) => ({
        windows: state.windows.filter((editorWindow) => editorWindow.id !== windowId),
        pendingDrafts: state.pendingDrafts.filter((pendingId) => pendingId !== windowId),
      })),

    setPendingDraft: (windowId, pending) =>
      set((state) => {
        const known = state.pendingDrafts.includes(windowId);
        if (known === pending) return state;
        return {
          pendingDrafts: pending
            ? [...state.pendingDrafts, windowId]
            : state.pendingDrafts.filter((pendingId) => pendingId !== windowId),
        };
      }),

    closeModel: () =>
      set({
        ...initialState,
        folders: get().folders,
        recents: get().recents,
        typeCatalogs: get().typeCatalogs,
        sessionId: get().sessionId,
      }),

    loadRecents: async (token) =>
      set({ recents: await LynxModelerServices.listRecentModels(token) }),

    loadTypeCatalog: async (token, dialect) => {
      if (get().typeCatalogs[dialect]) return;
      const catalog = await LynxModelerServices.getTypeCatalog(token, dialect);
      set((state) => ({ typeCatalogs: { ...state.typeCatalogs, [dialect]: catalog } }));
    },

    openModel: async (token) => {
      const opened = await LynxModelerServices.openModel(token);
      if (!opened) return false;
      startSession(opened.model, opened.path, false);
      get()
        .loadRecents(token)
        .catch(() => undefined);
      return true;
    },

    openRecent: async (token, path) => {
      const opened = await LynxModelerServices.openModelPath(token, path);
      startSession(opened.model, opened.path, false);
      get()
        .loadRecents(token)
        .catch(() => undefined);
    },

    removeRecent: async (token, recentId) => {
      await LynxModelerServices.removeRecentModel(token, recentId);
      set((state) => ({ recents: state.recents.filter((recent) => recent.id !== recentId) }));
    },

    importPgModeler: async (token) => {
      const result = await LynxModelerServices.importPgModeler(token);
      if (!result) return false;
      startSession(
        result.model,
        result.sourcePath || null,
        false,
        result.issues.length ? result.issues : null
      );
      return true;
    },

    saveModel: async (token, saveAs = false) => {
      const { model, filePath } = get();
      if (!model) return null;
      const directory = filePath ? directoryOf(filePath) : '';
      const destination = saveAs || !filePath ? directory : filePath;
      const savedPath = await LynxModelerServices.saveModel(token, destination, model);
      if (!savedPath) return null;
      if (get().model === model) set({ dirty: false });
      set({ filePath: savedPath, savedModel: model });
      get()
        .loadRecents(token)
        .catch(() => undefined);
      get()
        .loadFolders(token)
        .catch(() => undefined);
      return savedPath;
    },

    applyChange: (change, coalesceKey) => {
      const { model, past, lastChange } = get();
      if (!model) return;
      const nextModel = change(model);
      if (nextModel === model) return;
      const now = Date.now();
      const coalesce = Boolean(
        coalesceKey && lastChange?.key === coalesceKey && now - lastChange.at < COALESCE_WINDOW_MS
      );
      set({
        dirty: true,
        future: [],
        model: nextModel,
        lastChange: coalesceKey ? { key: coalesceKey, at: now } : null,
        past: coalesce ? past : [...past, model].slice(-HISTORY_LIMIT),
      });
    },

    updateLayout: (layout) => {
      const { model } = get();
      if (!model) return;
      set({ dirty: true, model: { ...model, layout } });
    },

    undo: () => {
      const { model, past, future } = get();
      if (!model || !past.length) return;
      const previous = past[past.length - 1];
      set({
        lastChange: null,
        dirty: true,
        past: past.slice(0, -1),
        future: [{ ...model }, ...future],
        model: { ...previous, layout: model.layout },
      });
    },

    redo: () => {
      const { model, past, future } = get();
      if (!model || !future.length) return;
      const [next, ...remaining] = future;
      set({
        lastChange: null,
        dirty: true,
        future: remaining,
        past: [...past, model],
        model: { ...next, layout: model.layout },
      });
    },
  };
});
