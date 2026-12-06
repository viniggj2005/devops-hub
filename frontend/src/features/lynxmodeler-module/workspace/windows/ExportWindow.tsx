import toast from 'react-hot-toast';
import IssueList from '../components/IssueList';
import type { WindowProps } from './WindowTypes';
import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../../contexts/AuthContext';
import { diffWindow } from '../../functions/EditorWindows';
import { useLynxModelerStore } from '../../LynxModelerStore';
import ApplyResultPanel from '../components/ApplyResultPanel';
import { useTranslation } from '../../../i18n/useTranslation';
import { useDatabaseApply } from '../../hooks/useDatabaseApply';
import { errorMessage } from '../../../shared/functions/ErrorMessage';
import { LynxModelerServices } from '../../services/LynxModelerServices';
import DatabaseTargetPicker from '../../components/DatabaseTargetPicker';
import { dataDictionaryLabels } from '../../functions/DataDictionaryLabels';
import FloatingWindow from '../../../shared/components/windows/FloatingWindow';
import { sectionTitle, primaryButton, secondaryButton } from '../../components/FormStyles';
import {
  Play,
  Loader2,
  BookOpen,
  FileDown,
  FileCode2,
  TriangleAlert,
  DatabaseBackup,
} from 'lucide-react';
import type {
  DdlResult,
  ApplyResult,
  DatabaseTarget,
  ModelExportFormat,
} from '../../../../interfaces/LynxModelerInterfaces';
import SqlEditor, {
  type SqlEditorHandle,
} from '../../../talpadb-module/workspace/query/components/SqlEditor';

const fileFormats: { format: ModelExportFormat; icon: typeof FileDown }[] = [
  { format: 'lynx', icon: FileDown },
  { format: 'dbm', icon: FileDown },
  { format: 'sql', icon: FileCode2 },
  { format: 'html', icon: BookOpen },
];

const ExportWindow: React.FC<WindowProps<'export'>> = ({ editorWindow, initialRect }) => {
  const { token } = useAuth();
  const applyToDatabase = useDatabaseApply();
  const { language, dictionary, formatMessage } = useTranslation();
  const databaseTexts = dictionary.lynxmodeler.database;
  const editorRef = useRef<SqlEditorHandle>(null);
  const model = useLynxModelerStore((state) => state.model);
  const { closeWindow, focusWindow, openWindow } = useLynxModelerStore.getState();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ddl, setDdl] = useState<DdlResult | null>(null);
  const [target, setTarget] = useState<DatabaseTarget | null>(null);
  const [exporting, setExporting] = useState<ModelExportFormat | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);
  const windowId = editorWindow.id;

  useEffect(() => {
    if (!token || !model) return;
    let cancelled = false;
    setLoading(true);
    LynxModelerServices.generateDdl(token, model)
      .then((generated) => {
        if (cancelled) return;
        setDdl(generated);
        setError(null);
      })
      .catch((ddlError) => !cancelled && setError(errorMessage(ddlError)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [token, model]);

  const sql = ddl?.sql ?? '';

  useEffect(() => {
    editorRef.current?.setValue(sql);
  }, [sql]);

  if (!model) return null;

  const formatLabels: Record<ModelExportFormat, string> = {
    sql: databaseTexts.exportSql,
    dbm: databaseTexts.exportDbm,
    lynx: databaseTexts.exportLynx,
    html: databaseTexts.exportHtml,
  };

  const exportFile = async (format: ModelExportFormat) => {
    if (!token) return;
    setExporting(format);
    try {
      const path =
        format === 'html'
          ? await LynxModelerServices.exportDataDictionary(
              token,
              model,
              dataDictionaryLabels(dictionary, language, model.dialect)
            )
          : await LynxModelerServices.exportModelFile(token, model, format);
      if (path) toast.success(formatMessage(databaseTexts.fileExported, { path }));
    } catch (exportError) {
      toast.error(
        formatMessage(databaseTexts.exportFileFailed, { error: errorMessage(exportError) })
      );
    } finally {
      setExporting(null);
    }
  };

  const errorCount = ddl?.issues.filter((issue) => issue.severity === 'error').length ?? 0;

  return (
    <FloatingWindow
      minWidth={600}
      minHeight={360}
      layer={editorWindow.layer}
      initialRect={initialRect}
      title={databaseTexts.exportTitle}
      icon={<DatabaseBackup className="w-4 h-4 text-indigo-500" />}
      onClose={() => closeWindow(windowId)}
      onFocus={() => focusWindow(windowId)}
      footer={
        <>
          <button className={secondaryButton} onClick={() => openWindow(diffWindow())}>
            {databaseTexts.openDiff}
          </button>
          <button className={`${secondaryButton} ml-auto`} onClick={() => closeWindow(windowId)}>
            {databaseTexts.close}
          </button>
          <button
            className={`${primaryButton} !h-8 !text-xs`}
            disabled={!sql || !target || loading}
            onClick={() => target && applyToDatabase(target, sql, setApplyResult)}
          >
            <Play className="w-3.5 h-3.5" /> {databaseTexts.export}
          </button>
        </>
      }
    >
      <div className="px-3 py-2 space-y-1.5 border-b border-gray-200 dark:border-white/5">
        <p className={sectionTitle}>{databaseTexts.saveAsFile}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {fileFormats.map(({ format, icon: FormatIcon }) => {
            const unsupported = format === 'dbm' && model.dialect !== 'postgres';
            return (
              <button
                key={format}
                className={secondaryButton}
                disabled={exporting !== null || unsupported}
                title={unsupported ? databaseTexts.dbmPostgresOnly : undefined}
                onClick={() => exportFile(format)}
              >
                {exporting === format ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FormatIcon className="w-3.5 h-3.5" />
                )}
                {formatLabels[format]}
              </button>
            );
          })}
        </div>
      </div>
      <div className="px-3 py-2 space-y-2 border-b border-gray-200 dark:border-white/5 bg-gray-50/60 dark:bg-white/[0.02]">
        <p className={sectionTitle}>{databaseTexts.runOnDatabase}</p>
        <DatabaseTargetPicker dialects={[model.dialect]} value={target} onChange={setTarget} />
        <p className="flex items-start gap-1.5 text-[11px] text-gray-500 dark:text-zinc-400">
          <TriangleAlert className="w-3.5 h-3.5 shrink-0 text-amber-500" />
          {databaseTexts.exportHint}
        </p>
      </div>
      {applyResult && (
        <ApplyResultPanel result={applyResult} onDismiss={() => setApplyResult(null)} />
      )}
      {errorCount > 0 && (
        <p className="px-3 py-1.5 text-[11px] text-rose-600 dark:text-rose-400 border-b border-gray-100 dark:border-white/5">
          {formatMessage(dictionary.lynxmodeler.ddl.errorsWarning, { count: errorCount })}
        </p>
      )}
      {error ? (
        <p className="p-4 text-sm text-rose-600 dark:text-rose-400">
          {formatMessage(dictionary.lynxmodeler.ddl.failed, { error })}
        </p>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {loading && (
            <p className="flex items-center gap-2 px-3 py-1.5 text-xs text-gray-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />{' '}
              {dictionary.lynxmodeler.ddl.generating}
            </p>
          )}
          {Boolean(ddl?.issues.length) && errorCount > 0 && (
            <div className="max-h-[30%] overflow-y-auto p-2 border-b border-gray-200 dark:border-white/5">
              <IssueList issues={ddl?.issues.filter((issue) => issue.severity === 'error') ?? []} />
            </div>
          )}
          <div className="flex-1 min-h-0">
            <SqlEditor ref={editorRef} readOnly initialValue={sql} engine={model.dialect} />
          </div>
        </div>
      )}
    </FloatingWindow>
  );
};

export default ExportWindow;
