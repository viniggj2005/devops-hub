import toast from 'react-hot-toast';
import type { WindowProps } from './WindowTypes';
import IssueList from '../components/IssueList';
import ApplyResultPanel from '../components/ApplyResultPanel';
import { useAuth } from '../../../../contexts/AuthContext';
import { useLynxModelerStore } from '../../LynxModelerStore';
import { useTranslation } from '../../../i18n/useTranslation';
import { useDatabaseApply } from '../../hooks/useDatabaseApply';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { copyToClipboard } from '../../../shared/functions/clipboard';
import { errorMessage } from '../../../shared/functions/ErrorMessage';
import { LynxModelerServices } from '../../services/LynxModelerServices';
import DatabaseTargetPicker from '../../components/DatabaseTargetPicker';
import FloatingWindow from '../../../shared/components/windows/FloatingWindow';
import {
  toolButton,
  sectionTitle,
  primaryButton,
  segmentButton,
} from '../../components/FormStyles';
import {
  Copy,
  Play,
  Loader2,
  FileDiff,
  Download,
  RefreshCw,
  FolderOpen,
  CircleCheck,
  DatabaseZap,
} from 'lucide-react';
import type {
  LynxModel,
  DiffAction,
  DiffResult,
  ApplyResult,
  DatabaseTarget,
  DatabaseDiffOptions,
} from '../../../../interfaces/LynxModelerInterfaces';
import SqlEditor, {
  type SqlEditorHandle,
} from '../../../talpadb-module/workspace/query/components/SqlEditor';

const COMPARE_DELAY_MS = 400;

type CompareSource = 'saved' | 'file' | 'database';

const actionStyles: Record<DiffAction, string> = {
  added: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  removed: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  changed: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  renamed: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
};

const DiffWindow: React.FC<WindowProps<'diff'>> = ({ editorWindow, initialRect }) => {
  const { token } = useAuth();
  const applyToDatabase = useDatabaseApply();
  const { dictionary, formatMessage } = useTranslation();
  const diffTexts = dictionary.lynxmodeler.diff;
  const databaseTexts = dictionary.lynxmodeler.database;
  const editorRef = useRef<SqlEditorHandle>(null);
  const model = useLynxModelerStore((state) => state.model);
  const savedModel = useLynxModelerStore((state) => state.savedModel);
  const { closeWindow, focusWindow } = useLynxModelerStore.getState();
  const [loading, setLoading] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DiffResult | null>(null);
  const [source, setSource] = useState<CompareSource>('saved');
  const [target, setTarget] = useState<DatabaseTarget | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);
  const [databaseResult, setDatabaseResult] = useState<DiffResult | null>(null);
  const [compared, setCompared] = useState<{ path: string; model: LynxModel } | null>(null);
  const [options, setOptions] = useState<DatabaseDiffOptions>({
    keepMissing: true,
    dropMissingColumns: false,
  });
  const windowId = editorWindow.id;
  const modelRef = useRef(model);
  const baseModel =
    source === 'saved' ? savedModel : source === 'file' ? (compared?.model ?? null) : null;
  modelRef.current = model;

  useEffect(() => {
    const currentModel = modelRef.current;
    if (source === 'database') return;
    if (!token || !currentModel || !baseModel) {
      setResult(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      LynxModelerServices.diffModels(token, baseModel, currentModel)
        .then((diff) => {
          if (cancelled) return;
          setResult(diff);
          setError(null);
        })
        .catch((diffError) => !cancelled && setError(errorMessage(diffError)))
        .finally(() => !cancelled && setLoading(false));
    }, COMPARE_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    token,
    source,
    model?.name,
    model?.types,
    model?.tables,
    model?.schemas,
    model?.dialect,
    model?.sequences,
    baseModel,
    generation,
  ]);

  const compareWithDatabase = useCallback(async () => {
    const currentModel = modelRef.current;
    if (!token || !currentModel || !target) return;
    setLoading(true);
    try {
      setDatabaseResult(
        await LynxModelerServices.diffWithDatabase(token, currentModel, target, options)
      );
      setError(null);
    } catch (diffError) {
      setDatabaseResult(null);
      setError(errorMessage(diffError));
    } finally {
      setLoading(false);
    }
  }, [token, target, options]);

  const targetKey = target ? `${target.connectionId}:${target.database}` : '';

  useEffect(() => setError(null), [source]);

  useEffect(() => {
    if (source !== 'database' || !targetKey) return;
    setDatabaseResult(null);
    setApplyResult(null);
    compareWithDatabase().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, targetKey, options.keepMissing, options.dropMissingColumns]);

  const shownResult = source === 'database' ? databaseResult : result;
  const sql = shownResult?.sql ?? '';

  useEffect(() => {
    editorRef.current?.setValue(sql);
  }, [sql]);

  if (!model) return null;

  const chooseFile = async () => {
    if (!token) return;
    try {
      const opened = await LynxModelerServices.chooseModelFile(token);
      if (!opened) return;
      setCompared(opened);
      setSource('file');
    } catch (chooseError) {
      toast.error(formatMessage(diffTexts.failed, { error: errorMessage(chooseError) }));
    }
  };

  const saveFile = async () => {
    if (!token || !sql) return;
    try {
      const fileName = `${model.name.replace(/[\\/:*?"<>|]+/g, '_') || 'model'}_migration.sql`;
      const path = await LynxModelerServices.saveTextFile(token, fileName, sql);
      if (path) toast.success(formatMessage(diffTexts.exported, { path }));
    } catch (saveError) {
      toast.error(formatMessage(diffTexts.failed, { error: errorMessage(saveError) }));
    }
  };

  const refresh = () =>
    source === 'database'
      ? compareWithDatabase().catch(() => undefined)
      : setGeneration((current) => current + 1);

  const applyOnServer = () => {
    if (!target || !sql) return;
    applyToDatabase(target, sql, (applied) => {
      setApplyResult(applied);
      if (applied && !applied.error) compareWithDatabase().catch(() => undefined);
    });
  };

  const changes = shownResult?.changes ?? [];
  const propertyLabel = (property?: string) =>
    property
      ? (diffTexts.properties[property as keyof typeof diffTexts.properties] ?? property)
      : '';
  const hint =
    source === 'saved'
      ? diffTexts.savedHint
      : source === 'file'
        ? formatMessage(diffTexts.fileHint, { path: compared?.path ?? '' })
        : formatMessage(databaseTexts.diffHint, { database: target?.database ?? '' });

  return (
    <FloatingWindow
      minWidth={680}
      minHeight={380}
      layer={editorWindow.layer}
      initialRect={initialRect}
      title={diffTexts.title}
      icon={<FileDiff className="w-4 h-4 text-indigo-500" />}
      onClose={() => closeWindow(windowId)}
      onFocus={() => focusWindow(windowId)}
    >
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-gray-200 dark:border-white/5">
        <span className={sectionTitle}>{diffTexts.compareWith}</span>
        <div className="flex gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-white/5">
          <button className={segmentButton(source === 'saved')} onClick={() => setSource('saved')}>
            {diffTexts.savedVersion}
          </button>
          <button
            className={segmentButton(source === 'file')}
            onClick={compared ? () => setSource('file') : chooseFile}
          >
            {diffTexts.otherFile}
          </button>
          <button
            className={segmentButton(source === 'database')}
            onClick={() => setSource('database')}
          >
            {databaseTexts.source}
          </button>
        </div>
        {source === 'file' && (
          <button className={toolButton} onClick={chooseFile} title={compared?.path}>
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="max-w-[260px] truncate font-mono text-[11px]">{compared?.path}</span>
          </button>
        )}
        {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-400" />}
        <div className="ml-auto flex items-center gap-1">
          <button className={toolButton} onClick={refresh} title={diffTexts.refresh}>
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            className={toolButton}
            disabled={!sql}
            onClick={() => copyToClipboard(sql, diffTexts.copied)}
          >
            <Copy className="w-3.5 h-3.5" /> {diffTexts.copy}
          </button>
          <button className={toolButton} disabled={!sql} onClick={saveFile}>
            <Download className="w-3.5 h-3.5" /> {diffTexts.saveFile}
          </button>
          {source === 'database' && (
            <button
              className={`${primaryButton} !h-8 !px-3 !text-xs`}
              disabled={!sql || !target || loading}
              onClick={applyOnServer}
            >
              <Play className="w-3.5 h-3.5" /> {databaseTexts.apply}
            </button>
          )}
        </div>
      </div>
      {source === 'database' && (
        <div className="flex flex-wrap items-start gap-x-6 gap-y-2 px-3 py-2 border-b border-gray-200 dark:border-white/5 bg-gray-50/60 dark:bg-white/[0.02]">
          <DatabaseTargetPicker dialects={[model.dialect]} value={target} onChange={setTarget} />
          <div className="space-y-1 text-xs text-gray-700 dark:text-zinc-300">
            <label className="flex items-center gap-2" title={databaseTexts.keepMissingHint}>
              <input
                type="checkbox"
                className="accent-indigo-600"
                checked={options.keepMissing}
                onChange={(event) =>
                  setOptions((current) => ({ ...current, keepMissing: event.target.checked }))
                }
              />
              {databaseTexts.keepMissing}
            </label>
            <label
              className={`flex items-center gap-2 pl-5 ${options.keepMissing ? '' : 'opacity-40'}`}
            >
              <input
                type="checkbox"
                className="accent-indigo-600"
                disabled={!options.keepMissing}
                checked={options.dropMissingColumns}
                onChange={(event) =>
                  setOptions((current) => ({
                    ...current,
                    dropMissingColumns: event.target.checked,
                  }))
                }
              />
              {databaseTexts.dropMissingColumns}
            </label>
          </div>
        </div>
      )}
      <p className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] text-gray-400 dark:text-zinc-500 border-b border-gray-100 dark:border-white/5">
        {source === 'database' && <DatabaseZap className="w-3 h-3" />}
        {hint}
      </p>
      {applyResult && (
        <ApplyResultPanel result={applyResult} onDismiss={() => setApplyResult(null)} />
      )}

      {error ? (
        <p className="p-4 text-sm text-rose-600 dark:text-rose-400">
          {formatMessage(diffTexts.failed, { error })}
        </p>
      ) : shownResult && changes.length === 0 ? (
        <p className="m-auto flex items-center gap-2 p-8 text-sm text-gray-500 dark:text-zinc-400">
          <CircleCheck className="w-4 h-4 text-emerald-500" />
          {source === 'database' ? databaseTexts.inSync : diffTexts.noChanges}
        </p>
      ) : (
        <div className="flex-1 min-h-0 flex">
          <div className="w-[38%] min-w-[240px] flex flex-col border-r border-gray-200 dark:border-white/5">
            <h3 className={`${sectionTitle} px-3 pt-2 pb-1`}>
              {diffTexts.changes} <span className="tabular-nums">({changes.length})</span>
            </h3>
            <ul className="flex-1 min-h-0 overflow-y-auto px-1.5 pb-2 space-y-0.5">
              {changes.map((change, changePosition) => (
                <li
                  key={`${change.object}:${change.name}:${change.property}:${changePosition}`}
                  className="flex items-start gap-2 px-1.5 py-1 rounded-md text-xs hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  <span
                    className={`shrink-0 mt-0.5 px-1.5 rounded text-[9px] font-bold uppercase ${actionStyles[change.action]}`}
                  >
                    {diffTexts.actions[change.action]}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate">
                      <span className="text-gray-400">{diffTexts.objects[change.object]} </span>
                      <span className="font-mono text-gray-800 dark:text-zinc-200">
                        {change.name}
                      </span>
                      {change.property && (
                        <span className="text-gray-400"> · {propertyLabel(change.property)}</span>
                      )}
                    </div>
                    {(change.from || change.to) && (
                      <div
                        className="font-mono text-[11px] text-gray-500 dark:text-zinc-400 truncate"
                        title={`${change.from ?? ''} → ${change.to ?? ''}`}
                      >
                        {change.from && (
                          <span className="line-through opacity-70">{change.from}</span>
                        )}
                        {change.from && change.to && ' → '}
                        {change.to}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex-1 min-w-0 flex flex-col">
            {Boolean(shownResult?.issues.length) && (
              <div className="max-h-[35%] overflow-y-auto p-2 border-b border-gray-200 dark:border-white/5">
                <IssueList issues={shownResult?.issues ?? []} />
              </div>
            )}
            <div className="flex-1 min-h-0">
              <SqlEditor ref={editorRef} readOnly initialValue={sql} engine={model.dialect} />
            </div>
          </div>
        </div>
      )}
    </FloatingWindow>
  );
};

export default DiffWindow;
