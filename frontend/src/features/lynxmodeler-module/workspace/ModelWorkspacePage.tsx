import toast from 'react-hot-toast';
import DdlPanel from './panels/DdlPanel';
import IssuesPanel from './panels/IssuesPanel';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../../appFrame/AppStore';
import { useAuth } from '../../../contexts/AuthContext';
import { useModelIssues } from '../hooks/useModelIssues';
import WorkspaceWindows from './windows/WorkspaceWindows';
import { useLynxModelerStore } from '../LynxModelerStore';
import ImportReportModal from './modals/ImportReportModal';
import { useTranslation } from '../../i18n/useTranslation';
import { useModelActions } from '../hooks/useModelActions';
import { useTableActions } from '../hooks/useTableActions';
import { typeReferenceOf } from '../functions/TypeEditing';
import ModelDiagramView from './components/ModelDiagramView';
import { useTabVisible } from '../../appFrame/TabVisibility';
import { countBySeverity } from '../functions/IssueMessages';
import { useWorkspaceMenus } from '../hooks/useWorkspaceMenus';
import React, { useCallback, useEffect, useState } from 'react';
import { typeListId, baseTypeListId } from './editor/EditorTypes';
import { errorMessage } from '../../shared/functions/ErrorMessage';
import { compactInput, primaryButton, toolButton } from '../components/FormStyles';
import { schemaNamesOf, visibleSchemaOf } from '../functions/SchemaEditing';
import { LynxModelerServices } from '../services/LynxModelerServices';
import ImportDatabaseModal from '../home/components/ImportDatabaseModal';
import type { DiagramPoint } from '../../../interfaces/DiagramInterfaces';
import ConvertDialectModal, { conversionTargets } from './modals/ConvertDialectModal';
import type { LynxDialect, ConversionResult } from '../../../interfaces/LynxModelerInterfaces';
import {
  diffWindow,
  tableWindow,
  typesWindow,
  exportWindow,
  schemasWindow,
} from '../functions/EditorWindows';
import {
  X,
  Save,
  Undo2,
  Redo2,
  Code2,
  Repeat,
  Shapes,
  FileUp,
  FileDiff,
  FilePlus2,
  FolderOpen,
  FolderTree,
  CirclePlus,
  DatabaseZap,
  TriangleAlert,
  DatabaseBackup,
  SquareArrowOutUpRight,
} from 'lucide-react';

type BottomPanel = 'ddl' | 'issues' | null;

const isTypingTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

const ModelWorkspacePage: React.FC = () => {
  const { token } = useAuth();
  const tabVisible = useTabVisible();
  const actions = useModelActions();
  const tableActions = useTableActions();
  const [importing, setImporting] = useState(false);
  const { dictionary, formatMessage } = useTranslation();
  const dialectNames = dictionary.lynxmodeler.dialects;
  const workspaceTexts = dictionary.lynxmodeler.workspace;
  const detachTab = useAppStore((state) => state.detachTab);
  const showDdl = useCallback(() => setBottomPanel('ddl'), []);
  const [bottomPanel, setBottomPanel] = useState<BottomPanel>(null);
  const [conversion, setConversion] = useState<ConversionResult | null>(null);
  const lynxTabId = useAppStore((state) => state.tabs.find((tab) => tab.type === 'lynxmodeler')?.id);
  const canDetach = useAppStore((state) => Boolean(lynxTabId && state.canOpenInNewWindow(lynxTabId)));
  const menus = useWorkspaceMenus(showDdl);
  const {
    view,
    model,
    dirty,
    past,
    future,
    filePath,
    sessionId,
    schemaFilter,
    typeCatalogs,
    selectedTableId,
  } = useLynxModelerStore(
    useShallow((state) => ({
      view: state.view,
      model: state.model,
      dirty: state.dirty,
      past: state.past,
      future: state.future,
      filePath: state.filePath,
      sessionId: state.sessionId,
      schemaFilter: state.schemaFilter,
      typeCatalogs: state.typeCatalogs,
      selectedTableId: state.selectedTableId,
    }))
  );
  const { undo, redo, applyChange, selectTable, openWindow, setSchemaFilter } =
    useLynxModelerStore.getState();
  const visibleSchema = model ? visibleSchemaOf(model, schemaFilter) : null;
  const newTableSchema = visibleSchema ?? undefined;
  const { issues, validating } = useModelIssues(model);
  const { errors, warnings } = countBySeverity(issues);
  const dialect = model?.dialect;

  useEffect(() => {
    if (token && dialect)
      useLynxModelerStore
        .getState()
        .loadTypeCatalog(token, dialect)
        .catch(() => undefined);
  }, [token, dialect]);

  const createTableAt = useCallback(
    (point: DiagramPoint) => tableActions.createTable(point, newTableSchema),
    [tableActions, newTableSchema]
  );

  const previewConversion = async (targetDialect: LynxDialect) => {
    if (!token || !model) return;
    try {
      setConversion(await LynxModelerServices.convertModel(token, model, targetDialect));
    } catch (error) {
      toast.error(formatMessage(workspaceTexts.convertFailed, { error: errorMessage(error) }));
    }
  };

  const applyConversion = () => {
    if (!conversion) return;
    const converted = conversion.model;
    applyChange(() => converted);
    setConversion(null);
    toast.success(
      formatMessage(dictionary.lynxmodeler.convert.converted, {
        dialect: dialectNames[converted.dialect],
      })
    );
  };

  const openIssueTarget = (tableName: string | undefined, typeName: string | undefined) => {
    const table = tableName
      ? model?.tables.find((candidate) => candidate.name === tableName)
      : undefined;
    if (table) {
      if (visibleSchema && table.schema !== visibleSchema) setSchemaFilter(table.schema);
      selectTable(table.id);
      openWindow(tableWindow(table.id));
      return;
    }
    const userType = typeName
      ? model?.types.find((candidate) => candidate.name === typeName)
      : undefined;
    if (userType) openWindow(typesWindow(userType.id));
  };

  useEffect(() => {
    if (!tabVisible || view !== 'workspace' || !model) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (modifier && key === 's') {
        event.preventDefault();
        actions.save(event.shiftKey);
        return;
      }
      if (isTypingTarget(event.target)) return;
      if (modifier && key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if (modifier && (key === 'y' || (key === 'z' && event.shiftKey))) {
        event.preventDefault();
        redo();
      } else if (event.key === 'Enter' && selectedTableId) {
        openWindow(tableWindow(selectedTableId));
      } else if (event.key === 'Delete' && selectedTableId) {
        const table = model.tables.find((candidate) => candidate.id === selectedTableId);
        if (table) tableActions.deleteTable(table);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [tabVisible, view, model, selectedTableId, actions, tableActions, undo, redo, openWindow]);

  if (!model) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 p-8 text-center">
        <h2 className="text-lg font-semibold text-gray-800 dark:text-zinc-100">
          {workspaceTexts.noModel}
        </h2>
        <p className="max-w-md text-sm text-gray-500 dark:text-zinc-400">
          {workspaceTexts.noModelHint}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            className={primaryButton}
            onClick={() => useLynxModelerStore.getState().setView('home')}
          >
            <FilePlus2 className="w-4 h-4" /> {dictionary.lynxmodeler.home.newModel}
          </button>
          <button className={toolButton} onClick={actions.openModel}>
            <FolderOpen className="w-4 h-4" /> {dictionary.lynxmodeler.home.openModel}
          </button>
          <button className={toolButton} onClick={() => setImporting(true)}>
            <DatabaseZap className="w-4 h-4" /> {dictionary.lynxmodeler.home.importDatabase}
          </button>
          <button className={toolButton} onClick={actions.importPgModeler}>
            <FileUp className="w-4 h-4" /> {dictionary.lynxmodeler.home.importPgModeler}
          </button>
        </div>
        <ImportDatabaseModal
          isOpen={importing}
          onClose={() => setImporting(false)}
          onImport={actions.importFromDatabase}
        />
      </div>
    );
  }

  const catalog = typeCatalogs[model.dialect] ?? [];
  const togglePanel = (panel: Exclude<BottomPanel, null>) =>
    setBottomPanel((current) => (current === panel ? null : panel));
  const activeButton = (active: boolean) =>
    active ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300' : '';

  return (
    <div className="h-full flex flex-col">
      <datalist id={typeListId(model.dialect)}>
        {catalog.map((option) => (
          <option key={option.name} value={option.name} />
        ))}
        {model.types.map((userType) => (
          <option key={userType.id} value={typeReferenceOf(userType, model.dialect)} />
        ))}
      </datalist>
      <datalist id={baseTypeListId(model.dialect)}>
        {catalog.map((option) => (
          <option key={option.name} value={option.name} />
        ))}
      </datalist>

      <div className="flex flex-wrap items-center gap-1 px-3 py-2 border-b border-gray-200 dark:border-white/5 bg-white/60 dark:bg-zinc-900/40 flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0 px-2 mr-2">
          <span className="text-sm font-semibold text-gray-900 dark:text-white truncate max-w-[220px]">
            {model.name}
          </span>
          <span className="shrink-0 px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
            {dialectNames[model.dialect]}
          </span>
          {dirty && (
            <span
              title={workspaceTexts.unsaved}
              className="w-2 h-2 shrink-0 rounded-full bg-amber-500"
            />
          )}
          <span
            className="hidden lg:inline text-[11px] font-mono text-gray-400 dark:text-zinc-500 truncate max-w-[280px]"
            title={filePath ?? ''}
          >
            {filePath ?? workspaceTexts.untitled}
          </span>
        </div>
        <button
          className={toolButton}
          onClick={() => actions.save(false)}
          title={`${workspaceTexts.save} (Ctrl+S)`}
        >
          <Save className="w-3.5 h-3.5" /> {workspaceTexts.save}
        </button>
        <button
          className={toolButton}
          onClick={() => actions.save(true)}
          title={`${workspaceTexts.saveAs} (Ctrl+Shift+S)`}
        >
          {workspaceTexts.saveAs}
        </button>
        <span className="h-5 w-px mx-1 bg-gray-200 dark:bg-white/10" />
        <button
          className={toolButton}
          disabled={!past.length}
          onClick={undo}
          title={workspaceTexts.undo}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          className={toolButton}
          disabled={!future.length}
          onClick={redo}
          title={workspaceTexts.redo}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
        <span className="h-5 w-px mx-1 bg-gray-200 dark:bg-white/10" />
        <button
          className={toolButton}
          onClick={() => tableActions.createTable(null, newTableSchema)}
        >
          <CirclePlus className="w-3.5 h-3.5" /> {workspaceTexts.addTable}
        </button>
        <button className={toolButton} onClick={() => openWindow(typesWindow())}>
          <Shapes className="w-3.5 h-3.5" /> {workspaceTexts.types}
          {model.types.length > 0 && (
            <span className="tabular-nums text-gray-400">{model.types.length}</span>
          )}
        </button>
        {model.dialect === 'postgres' && (
          <button className={toolButton} onClick={() => openWindow(schemasWindow())}>
            <FolderTree className="w-3.5 h-3.5" /> {workspaceTexts.schemas}
          </button>
        )}
        {model.dialect === 'postgres' && (
          <select
            value={visibleSchema ?? ''}
            title={workspaceTexts.schemaFilter}
            aria-label={workspaceTexts.schemaFilter}
            onChange={(event) => setSchemaFilter(event.target.value || null)}
            className={`${compactInput} !w-auto max-w-[180px] h-8 font-semibold`}
          >
            <option value="">{workspaceTexts.allSchemas}</option>
            {schemaNamesOf(model).map((schema) => (
              <option key={schema} value={schema}>
                {schema}
              </option>
            ))}
          </select>
        )}
        <button
          className={toolButton}
          onClick={() => previewConversion(conversionTargets(model.dialect)[0])}
        >
          <Repeat className="w-3.5 h-3.5" /> {workspaceTexts.convertDialect}
        </button>
        <div className="ml-auto flex items-center gap-1">
          <button
            className={toolButton}
            onClick={() => setImporting(true)}
            title={workspaceTexts.importHint}
          >
            <DatabaseZap className="w-3.5 h-3.5" /> {workspaceTexts.import}
          </button>
          <button
            className={toolButton}
            onClick={() => openWindow(exportWindow())}
            title={workspaceTexts.exportHint}
          >
            <DatabaseBackup className="w-3.5 h-3.5" /> {workspaceTexts.export}
          </button>
          <button
            className={toolButton}
            onClick={() => openWindow(diffWindow())}
            title={workspaceTexts.diffHint}
          >
            <FileDiff className="w-3.5 h-3.5" /> {workspaceTexts.diff}
          </button>
          <button
            className={`${toolButton} ${activeButton(bottomPanel === 'issues')}`}
            onClick={() => togglePanel('issues')}
          >
            <TriangleAlert
              className={`w-3.5 h-3.5 ${errors ? 'text-rose-500' : warnings ? 'text-amber-500' : ''}`}
            />
            {workspaceTexts.issues}
            {errors + warnings > 0 && <span className="tabular-nums">{errors + warnings}</span>}
          </button>
          <button
            className={`${toolButton} ${activeButton(bottomPanel === 'ddl')}`}
            onClick={() => togglePanel('ddl')}
          >
            <Code2 className="w-3.5 h-3.5" /> {workspaceTexts.ddl}
          </button>
          {lynxTabId && canDetach && (
            <button
              className={toolButton}
              onClick={() => detachTab(lynxTabId)}
              title={dictionary.app.tabs.openInNewWindow}
              aria-label={dictionary.app.tabs.openInNewWindow}
            >
              <SquareArrowOutUpRight className="w-3.5 h-3.5" />
            </button>
          )}
          <button className={toolButton} onClick={actions.closeModel} title={workspaceTexts.close}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0">
          <ModelDiagramView
            key={`${sessionId}:${visibleSchema ?? ''}`}
            model={model}
            schema={visibleSchema}
            sessionId={sessionId}
            selectedTableId={selectedTableId}
            onSelectTable={selectTable}
            onCreateTable={createTableAt}
            tableMenuItems={menus.tableMenuItems}
            canvasMenuItems={menus.canvasMenuItems}
            relationMenuItems={menus.relationMenuItems}
          />
        </div>
        {bottomPanel && (
          <div className="h-[38%] min-h-[180px] border-t border-gray-200 dark:border-white/5 bg-white dark:bg-zinc-950">
            {bottomPanel === 'ddl' ? (
              <DdlPanel model={model} />
            ) : (
              <IssuesPanel issues={issues} validating={validating} onOpenTarget={openIssueTarget} />
            )}
          </div>
        )}
        <WorkspaceWindows />
      </div>

      <ConvertDialectModal
        from={model.dialect}
        preview={conversion}
        onApply={applyConversion}
        onSelectTarget={previewConversion}
        onClose={() => setConversion(null)}
      />
      <ImportReportModal />
      <ImportDatabaseModal
        isOpen={importing}
        onClose={() => setImporting(false)}
        onImport={actions.importFromDatabase}
      />
    </div>
  );
};

export default ModelWorkspacePage;
