import React, { useState } from 'react';
import toast from 'react-hot-toast';
import NewModelModal from './components/NewModelModal';
import { useAuth } from '../../../contexts/AuthContext';
import { useLynxModelerStore } from '../LynxModelerStore';
import { useTranslation } from '../../i18n/useTranslation';
import { useModelActions } from '../hooks/useModelActions';
import ImportDatabaseModal from './components/ImportDatabaseModal';
import { errorMessage } from '../../shared/functions/ErrorMessage';
import type {
  ModelFile,
  LynxDialect,
  ModelFolder,
  RecentModel,
} from '../../../interfaces/LynxModelerInterfaces';
import {
  FileUp,
  Trash2,
  FileCode,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  RefreshCw,
  DatabaseZap,
  TriangleAlert,
  SquareArrowOutUpRight,
} from 'lucide-react';

const cardClass =
  'group relative p-4 rounded-2xl border bg-white dark:bg-zinc-900/60 transition-all text-left';

const badgeClass =
  'shrink-0 px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold';

const sectionHeading =
  'text-xs font-bold uppercase tracking-wider text-gray-400 dark:text-zinc-500';

const iconAction =
  'p-1.5 rounded-md text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-300 hover:bg-indigo-500/10 transition-colors';

const relativePathOf = (file: ModelFile) =>
  file.path.startsWith(file.folder) ? file.path.slice(file.folder.length + 1) : file.path;

const LynxModelerHomePage: React.FC = () => {
  const { token } = useAuth();
  const actions = useModelActions();
  const { dictionary, formatMessage, language } = useTranslation();
  const homeTexts = dictionary.lynxmodeler.home;
  const folderTexts = dictionary.lynxmodeler.folders;
  const recents = useLynxModelerStore((state) => state.recents);
  const folders = useLynxModelerStore((state) => state.folders);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [creationFolder, setCreationFolder] = useState<string | null>(null);

  const dateFormatter = new Intl.DateTimeFormat(language, {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  const reportError = (error: unknown) => toast.error(errorMessage(error));

  const removeRecent = (event: React.MouseEvent, recent: RecentModel) => {
    event.stopPropagation();
    if (!token) return;
    useLynxModelerStore.getState().removeRecent(token, recent.id).catch(reportError);
  };

  const addFolder = () => {
    if (!token) return;
    useLynxModelerStore.getState().addFolder(token).catch(reportError);
  };

  const refreshFolders = async () => {
    if (!token) return;
    setRefreshing(true);
    try {
      await useLynxModelerStore.getState().loadFolders(token);
    } catch (error) {
      reportError(error);
    } finally {
      setRefreshing(false);
    }
  };

  const removeFolder = (folder: ModelFolder) => {
    if (!token) return;
    useLynxModelerStore.getState().removeFolder(token, folder.id).catch(reportError);
  };

  const locateFolder = (folder: ModelFolder) => {
    if (!token) return;
    useLynxModelerStore
      .getState()
      .locateFolder(token, folder.id)
      .then((located) => located && toast.success(folderTexts.located))
      .catch(reportError);
  };

  const openCreation = (folder: string | null) => {
    setCreationFolder(folder);
    setCreating(true);
  };

  const createModel = (name: string, dialect: LynxDialect, folder: string | null) =>
    folder ? actions.createModelInFolder(name, dialect, folder) : actions.newModel(name, dialect);

  const newWindowButton = (openInNewWindow: () => void) => (
    <button
      title={dictionary.app.tabs.openInNewWindow}
      aria-label={dictionary.app.tabs.openInNewWindow}
      onClick={(event) => {
        event.stopPropagation();
        openInNewWindow();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      className="p-1 rounded-md text-gray-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-indigo-600 dark:hover:text-indigo-300 hover:bg-indigo-500/10 transition-all"
    >
      <SquareArrowOutUpRight className="w-3.5 h-3.5" />
    </button>
  );

  const actionCards = [
    { icon: FilePlus2, label: homeTexts.newModel, onClick: () => openCreation(null) },
    { icon: FolderOpen, label: homeTexts.openModel, onClick: actions.openModel },
    { icon: DatabaseZap, label: homeTexts.importDatabase, onClick: () => setImporting(true) },
    { icon: FileUp, label: homeTexts.importPgModeler, onClick: actions.importPgModeler },
  ];

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{homeTexts.title}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-zinc-400">{homeTexts.subtitle}</p>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {actionCards.map(({ icon: Icon, label, onClick }) => (
          <button
            key={label}
            onClick={onClick}
            className="flex items-center gap-3 p-4 rounded-2xl border border-gray-200 dark:border-white/5 bg-white dark:bg-zinc-900/60 hover:border-indigo-500/50 hover:shadow-lg hover:shadow-indigo-500/10 transition-all text-left"
          >
            <span className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <Icon className="w-5 h-5" />
            </span>
            <span className="text-sm font-semibold text-gray-800 dark:text-zinc-100">{label}</span>
          </button>
        ))}
      </div>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 className={sectionHeading}>{folderTexts.title}</h2>
          <div className="ml-auto flex items-center gap-1">
            {folders.length > 0 && (
              <button className={iconAction} title={folderTexts.refresh} onClick={refreshFolders}>
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              onClick={addFolder}
              className="flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 transition-colors"
            >
              <FolderPlus className="w-3.5 h-3.5" /> {folderTexts.add}
            </button>
          </div>
        </div>
        {folders.length === 0 ? (
          <p className="p-6 rounded-2xl border border-dashed border-gray-200 dark:border-white/10 text-sm text-gray-500 dark:text-zinc-400 text-center">
            {folderTexts.empty}
          </p>
        ) : (
          folders.map((folder) => (
            <div
              key={folder.id}
              className="rounded-2xl border border-gray-200 dark:border-white/5 bg-white/60 dark:bg-zinc-900/30"
            >
              <div className="flex items-center gap-2 px-4 py-2.5 border-b border-gray-100 dark:border-white/5">
                <FolderOpen className="w-4 h-4 shrink-0 text-indigo-500" />
                <span
                  className="text-xs font-mono text-gray-700 dark:text-zinc-300 truncate"
                  title={folder.path}
                >
                  {folder.path}
                </span>
                <span className="shrink-0 text-[11px] text-gray-400">
                  {formatMessage(folderTexts.fileCount, { count: folder.files.length })}
                </span>
                <div className="ml-auto flex items-center gap-0.5">
                  {folder.exists && (
                    <button
                      className={iconAction}
                      title={folderTexts.newHere}
                      onClick={() => openCreation(folder.path)}
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    title={folderTexts.remove}
                    onClick={() => removeFolder(folder)}
                    className="p-1.5 rounded-md text-gray-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {!folder.exists ? (
                <div className="flex items-center gap-3 px-4 py-3 text-xs">
                  <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                    <TriangleAlert className="w-3.5 h-3.5" /> {folderTexts.missing}
                  </span>
                  <button
                    onClick={() => locateFolder(folder)}
                    className="flex items-center gap-1.5 h-7 px-2.5 rounded-lg font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 transition-colors"
                  >
                    <FolderSearch className="w-3.5 h-3.5" /> {folderTexts.locate}
                  </button>
                </div>
              ) : folder.files.length === 0 ? (
                <p className="px-4 py-3 text-xs text-gray-400 dark:text-zinc-500">
                  {folderTexts.noFiles}
                </p>
              ) : (
                <div className="p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {folder.files.map((file) => (
                    <div
                      key={file.path}
                      role="button"
                      title={file.path}
                      aria-disabled={file.invalid}
                      tabIndex={file.invalid ? -1 : 0}
                      onClick={() => !file.invalid && actions.openModelFile(file)}
                      onKeyDown={(event) =>
                        event.key === 'Enter' && !file.invalid && actions.openModelFile(file)
                      }
                      className={`${cardClass} ${
                        file.invalid
                          ? 'border-dashed border-gray-200 dark:border-white/10 opacity-60 cursor-not-allowed'
                          : 'cursor-pointer border-gray-200 dark:border-white/5 hover:border-indigo-500/50'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <FileCode className="w-4 h-4 mt-0.5 shrink-0 text-gray-400" />
                        <span className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                          {file.name}
                        </span>
                        <span className="ml-auto flex items-center gap-1">
                          <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-white/5 text-[10px] font-mono text-gray-500 dark:text-zinc-400">
                            .{file.kind}
                          </span>
                          {file.dialect && (
                            <span className={badgeClass}>
                              {dictionary.lynxmodeler.dialects[file.dialect] ?? file.dialect}
                            </span>
                          )}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] font-mono text-gray-400 dark:text-zinc-500 truncate">
                        {relativePathOf(file)}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-gray-500 dark:text-zinc-400">
                        <span>
                          {file.invalid
                            ? folderTexts.invalid
                            : file.kind === 'dbm'
                              ? folderTexts.pgModelerFile
                              : formatMessage(folderTexts.tables, { count: file.tables })}
                        </span>
                        <span className="flex items-center gap-1">
                          {formatMessage(folderTexts.modifiedAt, {
                            date: dateFormatter.format(new Date(file.modifiedAt)),
                          })}
                          {!file.invalid && newWindowButton(() => actions.openInNewWindow(file))}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {folder.truncated && (
                <p className="px-4 pb-3 text-[11px] text-amber-600 dark:text-amber-400">
                  {folderTexts.truncated}
                </p>
              )}
            </div>
          ))
        )}
      </section>

      <section>
        <h2 className={`mb-3 ${sectionHeading}`}>{homeTexts.recentTitle}</h2>
        {recents.length === 0 ? (
          <p className="p-6 rounded-2xl border border-dashed border-gray-200 dark:border-white/10 text-sm text-gray-500 dark:text-zinc-400 text-center">
            {homeTexts.noRecents}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {recents.map((recent) => (
              <div
                key={recent.id}
                role="button"
                tabIndex={0}
                onClick={() => recent.exists && actions.openRecent(recent.path)}
                onKeyDown={(event) =>
                  event.key === 'Enter' && recent.exists && actions.openRecent(recent.path)
                }
                className={`${cardClass} ${
                  recent.exists
                    ? 'cursor-pointer border-gray-200 dark:border-white/5 hover:border-indigo-500/50'
                    : 'border-dashed border-gray-200 dark:border-white/10 opacity-70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                    {recent.name}
                  </span>
                  <span className={badgeClass}>
                    {dictionary.lynxmodeler.dialects[recent.dialect] ?? recent.dialect}
                  </span>
                </div>
                <p
                  className="mt-1 text-[11px] font-mono text-gray-400 dark:text-zinc-500 truncate"
                  title={recent.path}
                >
                  {recent.path}
                </p>
                <div className="mt-3 flex items-center justify-between text-[11px] text-gray-500 dark:text-zinc-400">
                  {recent.exists ? (
                    <span>
                      {formatMessage(homeTexts.openedAt, {
                        date: dateFormatter.format(new Date(recent.openedAt)),
                      })}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                      <TriangleAlert className="w-3.5 h-3.5" /> {homeTexts.missingFile}
                    </span>
                  )}
                  <span className="flex items-center gap-0.5">
                    {recent.exists &&
                      newWindowButton(() => actions.openInNewWindow({ kind: 'lynx', path: recent.path }))}
                    <button
                      title={homeTexts.removeRecent}
                      onClick={(event) => removeRecent(event, recent)}
                      className="p-1 rounded-md text-gray-400 opacity-0 group-hover:opacity-100 hover:text-rose-500 hover:bg-rose-500/10 transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <NewModelModal
        isOpen={creating}
        folders={folders}
        onCreate={createModel}
        initialFolder={creationFolder}
        onClose={() => setCreating(false)}
      />
      <ImportDatabaseModal
        isOpen={importing}
        onClose={() => setImporting(false)}
        onImport={actions.importFromDatabase}
      />
    </div>
  );
};

export default LynxModelerHomePage;
