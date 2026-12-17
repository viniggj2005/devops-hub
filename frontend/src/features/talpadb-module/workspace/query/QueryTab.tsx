import toast from 'react-hot-toast';
import QueryToolbar from './components/QueryToolbar';
import { useTalpadbStore } from '../../TalpadbStore';
import type { SQLNamespace } from '@codemirror/lang-sql';
import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleX, Loader2 } from 'lucide-react';
import { startDrag } from '../../../shared/functions/DragFunctions';
import { getToken, useAuth } from '../../../../contexts/AuthContext';
import SqlEditor, { type SqlEditorHandle } from './components/SqlEditor';
import ResultsPanel, { type ResultsPanelTab } from './components/ResultsPanel';
import { TalpadbServices } from '../../services/TalpadbServices';
import { formatMessage } from '../../../i18n/Languages';
import { usePanelLayout } from '../../../settings/hooks/usePanelLayout';
import type { PanelLayout } from '../../../../interfaces/GeneralConfigsInterfaces';
import { useTranslation } from '../../../i18n/useTranslation';
import { currentDictionary, hasErrorCode } from '../../../i18n/TranslateError';
import {
  syncVariablesWithSql,
  interpolateSqlVariables,
  normalizeQueryVariableType,
} from './functions/QueryVariables';
import {
  engineOf,
  engineInfo,
  buildExplainSql,
  defaultSchemaFor,
} from '../../functions/DatabaseEngines';
import type {
  RunMode,
  TxStatus,
  SavedQuery,
  TableChanges,
  WorkspaceTab,
  QuerySession,
  QueryVariable,
  QueryExecution,
  TableSaveResult,
  QueryHistoryEntry,
} from '../../../../interfaces/TalpadbInterfaces';
import {
  generateId,
  resultToCsv,
  resultToJson,
  errorMessage,
  formatNumber,
  formatDuration,
  summarizeExecution,
  buildCompletionNamespace,
  errorLocation as locateError,
} from '../../functions/TreatmentFunctions';

const safeFileName = (title: string) =>
  title
    .replace(/\.sql$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .trim() || 'query';

const summarizeSave = (result: TableSaveResult) => {
  const queryTexts = currentDictionary().talpadb.queryTab;
  return [
    result.inserted && formatMessage(queryTexts.insertedCount, { count: result.inserted }),
    result.updated && formatMessage(queryTexts.updatedCount, { count: result.updated }),
    result.deleted && formatMessage(queryTexts.deletedCount, { count: result.deleted }),
  ]
    .filter(Boolean)
    .join(', ');
};

const minimumEditorRatio = 0.12;
const maximumEditorRatio = 0.85;

const defaultEditorRatios: Record<PanelLayout, number> = { below: 0.35, beside: 0.5 };

const clampEditorRatio = (ratio: number) => Math.min(maximumEditorRatio, Math.max(minimumEditorRatio, ratio));

const QueryTab: React.FC<{ tab: WorkspaceTab; active: boolean }> = ({ tab, active }) => {
  const { token } = useAuth();
  const { dictionary } = useTranslation();
  const queryTexts = dictionary.talpadb.queryTab;
  const resultsLayout = usePanelLayout('talpadb');
  const renameTab = useTalpadbStore((state) => state.renameTab);
  const updateTab = useTalpadbStore((state) => state.updateTab);
  const setTabTxStatus = useTalpadbStore((state) => state.setTabTxStatus);
  const connection = useTalpadbStore((state) =>
    state.connections.find((item) => item.id === tab.connectionId)
  );
  const engine = engineOf(connection);
  const info = engineInfo(engine);

  const mountedRef = useRef(true);
  const runningRef = useRef(false);
  const autoRunRef = useRef(false);
  const splitRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<string | null>(null);
  const editorRef = useRef<SqlEditorHandle>(null);
  const openingRef = useRef<Promise<string> | null>(null);
  const lastRunRef = useRef<{ mode: RunMode; text: string } | null>(null);

  const [elapsed, setElapsed] = useState(0);
  const [maxRows, setMaxRows] = useState(1000);
  const [running, setRunning] = useState(false);
  const [resultIndex, setResultIndex] = useState(0);
  const [savingQuery, setSavingQuery] = useState(false);
  const [editorRatios, setEditorRatios] = useState(defaultEditorRatios);
  const [sqlText, setSqlText] = useState(tab.initialSql ?? '');
  const [runError, setRunError] = useState<string | null>(null);
  const [panel, setPanel] = useState<ResultsPanelTab>('results');
  const [txStatus, setTxStatus] = useState<TxStatus | null>(null);
  const [history, setHistory] = useState<QueryHistoryEntry[]>([]);
  const [session, setSession] = useState<QuerySession | null>(null);
  const [savedQueries, setSavedQueries] = useState<SavedQuery[]>([]);
  const [completion, setCompletion] = useState<SQLNamespace | undefined>();
  const [execution, setExecution] = useState<QueryExecution | null>(null);
  const [loadingSavedQueries, setLoadingSavedQueries] = useState(false);
  const [savedQueryName, setSavedQueryName] = useState(tab.savedQueryName ?? '');
  const [activeSavedQueryId, setActiveSavedQueryId] = useState<number | null>(
    tab.savedQueryId ?? null
  );
  const [errorPlace, setErrorPlace] = useState<{ line: number; column: number } | null>(null);
  const [variables, setVariables] = useState<QueryVariable[]>(() =>
    syncVariablesWithSql(tab.initialSql ?? '', tab.initialVariables ?? [])
  );

  const [variablesEnabled, setVariablesEnabled] = useState(true);
  const variablesEnabledRef = useRef(true);
  variablesEnabledRef.current = variablesEnabled;
  const variablesRef = useRef<QueryVariable[]>(variables);
  variablesRef.current = variables;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const sessionId = sessionRef.current;
      const currentToken = getToken();
      sessionRef.current = null;
      if (sessionId && currentToken)
        TalpadbServices.closeQuerySession(currentToken, sessionId).catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    TalpadbServices.getCompletionSchema(token, tab.connectionId, tab.database)
      .then((tables) => {
        if (!cancelled) setCompletion(buildCompletionNamespace(tables));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token, tab.connectionId, tab.database]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoadingSavedQueries(true);
    TalpadbServices.listSavedQueries(token, tab.connectionId, tab.database)
      .then((items) => {
        if (!cancelled) setSavedQueries(items);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingSavedQueries(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, tab.connectionId, tab.database]);

  useEffect(() => {
    if (!running) return;
    const startedAt = Date.now();
    setElapsed(0);
    const timer = window.setInterval(() => setElapsed(Date.now() - startedAt), 100);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    if (txStatus) setTabTxStatus(tab.id, txStatus);
  }, [txStatus, tab.id, setTabTxStatus]);

  useEffect(() => {
    if (active) editorRef.current?.focus();
  }, [active]);

  const handleEditorSqlChange = (nextSql: string) => {
    setSqlText(nextSql);
    setVariables((previousVariables) => syncVariablesWithSql(nextSql, previousVariables));
  };

  const ensureSession = (): Promise<string> => {
    if (sessionRef.current) return Promise.resolve(sessionRef.current);
    if (!openingRef.current) {
      openingRef.current = TalpadbServices.openQuerySession(
        token ?? '',
        tab.connectionId,
        tab.database
      )
        .then((opened) => {
          if (!mountedRef.current) {
            TalpadbServices.closeQuerySession(token ?? '', opened.sessionId).catch(
              () => undefined
            );
            throw new Error(queryTexts.tabClosed);
          }
          sessionRef.current = opened.sessionId;
          setSession(opened);
          return opened.sessionId;
        })
        .finally(() => {
          openingRef.current = null;
        });
    }
    return openingRef.current;
  };

  const addHistory = (sql: string, success: boolean, durationMs: number, summary: string) =>
    setHistory((entries) =>
      [
        { id: generateId(), sql, success, durationMs, summary, executedAt: Date.now() },
        ...entries,
      ].slice(0, 50)
    );

  const run = async (
    mode: RunMode = 'run',
    rerunText?: string,
    overrideVariables?: QueryVariable[]
  ) => {
    const editor = editorRef.current;
    if (!editor || !token || runningRef.current) return;

    const selection = editor.getSelection();
    const useSelection = rerunText === undefined && selection.text.trim().length > 0;
    const text = rerunText ?? (useSelection ? selection.text : editor.getValue());
    if (!text.trim()) {
      toast(queryTexts.emptyQuery);
      return;
    }

    const activeVariables = overrideVariables ?? variablesRef.current;
    const resolvedSqlText = variablesEnabledRef.current
      ? interpolateSqlVariables(text, activeVariables)
      : text;
    const { sql: statement, prefixLength } = buildExplainSql(engine, mode, resolvedSqlText);
    const offset = useSelection ? selection.from : 0;
    const markable = rerunText === undefined && resolvedSqlText === text;
    lastRunRef.current = { mode, text };

    editor.markError(null);
    runningRef.current = true;
    setRunning(true);
    setRunError(null);
    setErrorPlace(null);
    const startedAt = Date.now();
    const execute = async () =>
      TalpadbServices.executeQuery(token, await ensureSession(), statement, maxRows);

    try {
      let result: QueryExecution;
      try {
        result = await execute();
      } catch (error) {
        if (!hasErrorCode(error, 'talpadb.querySessionNotFound')) throw error;
        sessionRef.current = null;
        result = await execute();
      }
      if (!mountedRef.current) return;

      setExecution(result);
      setResultIndex(0);
      setTxStatus(result.txStatus);
      if (result.error) {
        setPanel('messages');
        const position = result.error.position - 1 - prefixLength;
        if (markable && result.error.position > 0 && position >= 0) {
          editor.markError(offset + position, result.error.message);
          setErrorPlace(locateError(editor.getValue(), offset + position + 1));
        }
      } else {
        setPanel(
          result.resultSets.some((resultSet) => resultSet.columns.length > 0)
            ? 'results'
            : 'messages'
        );
      }
      addHistory(resolvedSqlText, !result.error, result.durationMs, summarizeExecution(result));
    } catch (error) {
      if (!mountedRef.current) return;
      const message = errorMessage(error);
      setExecution(null);
      setRunError(message);
      setPanel('messages');
      addHistory(resolvedSqlText, false, Date.now() - startedAt, message);
    } finally {
      runningRef.current = false;
      if (mountedRef.current) setRunning(false);
    }
  };

  useEffect(() => {
    if (tab.autoRun && !autoRunRef.current) {
      autoRunRef.current = true;
      run('run');
    }
  }, []);

  const cancel = async () => {
    const sessionId = sessionRef.current;
    if (!sessionId || !token) return;
    try {
      await TalpadbServices.cancelQuery(token, sessionId);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const openFile = async () => {
    if (!token) return;
    try {
      const file = await TalpadbServices.openSqlFile(token);
      if (!file) return;
      editorRef.current?.setValue(file.content);
      setSqlText(file.content);
      setVariables((previous) => syncVariablesWithSql(file.content, previous));
      renameTab(tab.id, file.name);
    } catch (error) {
      toast.error(formatMessage(queryTexts.openFileFailed, { error: errorMessage(error) }));
    }
  };

  const saveFile = async () => {
    if (!token) return;
    try {
      const path = await TalpadbServices.saveTextFile(
        token,
        `${safeFileName(tab.title)}.sql`,
        editorRef.current?.getValue() ?? ''
      );
      if (path) toast.success(formatMessage(queryTexts.fileSaved, { path }));
    } catch (error) {
      toast.error(formatMessage(queryTexts.saveFailed, { error: errorMessage(error) }));
    }
  };

  const handleSaveNamedQuery = async (name: string) => {
    if (!token) return;
    const currentSql = editorRef.current?.getValue() ?? sqlText;
    if (!currentSql.trim()) {
      toast(queryTexts.emptySql);
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      toast(queryTexts.nameRequired);
      return;
    }

    const matchingId =
      activeSavedQueryId &&
      savedQueryName.trim().toLowerCase() === trimmedName.toLowerCase()
        ? activeSavedQueryId
        : null;

    setSavingQuery(true);
    try {
      const saved = await TalpadbServices.saveQuery(token, {
        id: matchingId,
        name: trimmedName,
        sql: currentSql,
        databaseName: tab.database,
        connectionId: tab.connectionId,
        variables: variablesRef.current,
      });

      setActiveSavedQueryId(saved.id);
      setSavedQueryName(saved.name);
      renameTab(tab.id, saved.name);
      updateTab(tab.id, {
        savedQueryId: saved.id,
        savedQueryName: saved.name,
        initialSql: saved.sql,
        initialVariables: saved.variables,
      });

      setSavedQueries((previousList) => {
        const filtered = previousList.filter((item) => item.id !== saved.id);
        return [saved, ...filtered];
      });

      toast.success(formatMessage(queryTexts.querySaved, { name: saved.name }));
    } catch (error) {
      toast.error(formatMessage(queryTexts.saveQueryFailed, { error: errorMessage(error) }));
    } finally {
      setSavingQuery(false);
    }
  };

  const handleSelectSavedQuery = (savedItem: SavedQuery, runImmediately: boolean) => {
    const normalizedVars: QueryVariable[] = (savedItem.variables ?? []).map((variableItem) => ({
      index: variableItem.index,
      value: variableItem.value ?? '',
      type: normalizeQueryVariableType(variableItem.type),
    }));
    const syncedVariables = syncVariablesWithSql(savedItem.sql, normalizedVars);

    editorRef.current?.setValue(savedItem.sql);
    setSqlText(savedItem.sql);
    setVariables(syncedVariables);
    variablesRef.current = syncedVariables;
    setActiveSavedQueryId(savedItem.id);
    setSavedQueryName(savedItem.name);
    renameTab(tab.id, savedItem.name);
    updateTab(tab.id, {
      savedQueryId: savedItem.id,
      savedQueryName: savedItem.name,
      initialSql: savedItem.sql,
      initialVariables: syncedVariables,
    });

    if (runImmediately) {
      run('run', savedItem.sql, syncedVariables);
    } else if (syncedVariables.length > 0) {
      setPanel('variables');
      toast.success(
        formatMessage(syncedVariables.length === 1 ? queryTexts.queryLoadedOne : queryTexts.queryLoadedOther, {
          name: savedItem.name,
          count: syncedVariables.length,
        })
      );
    } else {
      toast.success(formatMessage(queryTexts.queryLoaded, { name: savedItem.name }));
    }
  };

  const handleDeleteSavedQuery = async (id: number) => {
    if (!token) return;
    try {
      await TalpadbServices.deleteSavedQuery(token, id);
      setSavedQueries((previousList) => previousList.filter((item) => item.id !== id));
      if (activeSavedQueryId === id) {
        setActiveSavedQueryId(null);
        setSavedQueryName('');
      }
      toast.success(queryTexts.queryDeleted);
    } catch (error) {
      toast.error(formatMessage(queryTexts.deleteQueryFailed, { error: errorMessage(error) }));
    }
  };

  const exportResult = async (format: 'csv' | 'json', index: number) => {
    const resultSet = execution?.resultSets.filter((item) => item.columns.length > 0)[index];
    if (!resultSet || !token) return;
    try {
      const content = format === 'csv' ? resultToCsv(resultSet) : resultToJson(resultSet);
      const path = await TalpadbServices.saveTextFile(
        token,
        `${safeFileName(tab.title)}.${format}`,
        content
      );
      if (!path) return;
      if (resultSet.truncated) {
        toast(
          formatMessage(queryTexts.partialExport, {
            shown: formatNumber(resultSet.rows.length),
            total: formatNumber(resultSet.rowCount),
          })
        );
      } else {
        toast.success(formatMessage(queryTexts.exported, { path }));
      }
    } catch (error) {
      toast.error(formatMessage(queryTexts.exportFailed, { error: errorMessage(error) }));
    }
  };

  const saveChanges = async (changes: TableChanges) => {
    const sessionId = sessionRef.current;
    if (!token || !sessionId) return false;
    try {
      const result = await TalpadbServices.saveTableChanges(token, sessionId, changes);
      setTxStatus(result.txStatus);
      toast.success(
        result.committed
          ? formatMessage(queryTexts.changesSaved, { summary: summarizeSave(result) })
          : formatMessage(queryTexts.changesInTransaction, { summary: summarizeSave(result) })
      );
      const lastRun = lastRunRef.current;
      if (lastRun) run(lastRun.mode, lastRun.text);
      return true;
    } catch (error) {
      toast.error(formatMessage(queryTexts.saveFailed, { error: errorMessage(error) }));
      return false;
    }
  };

  const formatQuery = () => {
    try {
      editorRef.current?.format();
    } catch (error) {
      toast.error(formatMessage(queryTexts.formatFailed, { error: errorMessage(error) }));
    }
    editorRef.current?.focus();
  };

  const resultsBeside = resultsLayout === 'beside';
  const editorRatio = editorRatios[resultsLayout];
  const editorSize = `${editorRatio * 100}%`;

  const startSplit = (event: React.MouseEvent) => {
    const container = splitRef.current;
    if (!container) return;
    const { clientWidth, clientHeight } = container;
    const updateRatio = (ratio: number) =>
      setEditorRatios((current) => ({ ...current, [resultsLayout]: clampEditorRatio(ratio) }));
    if (resultsBeside) startDrag(event, 'col-resize', (deltaX) => updateRatio(editorRatio + deltaX / clientWidth));
    else startDrag(event, 'row-resize', (_deltaX, deltaY) => updateRatio(editorRatio + deltaY / clientHeight));
  };

  const hasError = Boolean(runError || execution?.error);

  return (
    <div className="flex flex-col h-full min-h-0">
      <QueryToolbar
        running={running}
        maxRows={maxRows}
        txStatus={txStatus}
        onSave={saveFile}
        onCancel={cancel}
        onFormat={formatQuery}
        onOpenFile={openFile}
        onRun={() => run('run')}
        savedQueryName={savedQueryName}
        onMaxRowsChange={setMaxRows}
        savingNamedQuery={savingQuery}
        variableCount={variables.length}
        variablesEnabled={variablesEnabled}
        onToggleVariables={() => setVariablesEnabled((enabled) => !enabled)}
        canAnalyze={info.supportsExplainAnalyze}
        savedQueriesCount={savedQueries.length}
        onSaveNamedQuery={handleSaveNamedQuery}
        onOpenVariables={() => setPanel('variables')}
        onOpenSavedQueries={() => setPanel('saved')}
        onExplain={(analyze) => run(analyze ? 'explain-analyze' : 'explain')}
      />

      <div ref={splitRef} className={`flex-1 min-h-0 min-w-0 flex ${resultsBeside ? 'flex-row' : 'flex-col'}`}>
        <div
          style={resultsBeside ? { width: editorSize } : { height: editorSize }}
          className={`flex-shrink-0 ${resultsBeside ? 'min-w-[200px]' : 'min-h-[80px]'}`}
        >
          <SqlEditor
            ref={editorRef}
            engine={engine}
            onSave={saveFile}
            schema={completion}
            onFormat={formatQuery}
            onRun={() => run('run')}
            onChange={handleEditorSqlChange}
            initialValue={tab.initialSql ?? ''}
            defaultSchema={defaultSchemaFor(engine, connection)}
            onExplain={(analyze) => run(analyze ? 'explain-analyze' : 'explain')}
            placeholder={queryTexts.editorPlaceholder}
          />
        </div>
        <div
          onMouseDown={startSplit}
          onDoubleClick={() => setEditorRatios((current) => ({ ...current, [resultsLayout]: defaultEditorRatios[resultsLayout] }))}
          className={`flex-shrink-0 group flex items-center justify-center border-gray-200 dark:border-white/5 bg-gray-50 dark:bg-zinc-900 ${
            resultsBeside ? 'w-2 cursor-col-resize border-x' : 'h-2 cursor-row-resize border-y'
          }`}
        >
          <div
            className={`rounded-full bg-gray-300 dark:bg-white/10 group-hover:bg-cyan-500/60 transition-colors ${
              resultsBeside ? 'h-10 w-1' : 'w-10 h-1'
            }`}
          />
        </div>
        <div className="flex-1 min-h-0 min-w-0">
          <ResultsPanel
            panel={panel}
            sqlText={sqlText}
            running={running}
            history={history}
            runError={runError}
            execution={execution}
            variables={variables}
            onExport={exportResult}
            resultIndex={resultIndex}
            savingQuery={savingQuery}
            onPanelChange={setPanel}
            errorLocation={errorPlace}
            savedQueries={savedQueries}
            onSaveChanges={saveChanges}
            savedQueryName={savedQueryName}
            onChangeVariables={setVariables}
            onResultIndexChange={setResultIndex}
            activeSavedQueryId={activeSavedQueryId}
            loadingSavedQueries={loadingSavedQueries}
            onSaveWithName={handleSaveNamedQuery}
            onDeleteSavedQuery={handleDeleteSavedQuery}
            onSelectSavedQuery={handleSelectSavedQuery}
            onLoadHistory={(sql) => {
              editorRef.current?.setValue(sql);
              setSqlText(sql);
              setVariables((previous) => syncVariablesWithSql(sql, previous));
              editorRef.current?.focus();
            }}
          />
        </div>
      </div>

      <div className="h-7 flex-shrink-0 flex items-center gap-3 px-3 border-t border-gray-200 dark:border-white/5 bg-gray-50/80 dark:bg-zinc-950/40 text-[11px] text-gray-500 dark:text-zinc-400">
        {running ? (
          <span className="flex items-center gap-1.5 text-cyan-600 dark:text-cyan-400">
            <Loader2 className="w-3 h-3 animate-spin" />
            {formatMessage(queryTexts.runningFor, { duration: formatDuration(elapsed) })}
          </span>
        ) : hasError ? (
          <span className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
            <CircleX className="w-3.5 h-3.5" />
            {queryTexts.executionError}
          </span>
        ) : execution ? (
          <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {summarizeExecution(execution)} · {formatDuration(execution.durationMs)}
          </span>
        ) : (
          <span>{queryTexts.ready}</span>
        )}
        <span className="ml-auto truncate">
          {tab.database} @ {tab.connectionName}
        </span>
        {session && (
          <span className="whitespace-nowrap">
            {info.label} {session.serverVersion}
            {session.backendPid ? ` · PID ${session.backendPid}` : ''}
          </span>
        )}
      </div>
    </div>
  );
};

export default QueryTab;
