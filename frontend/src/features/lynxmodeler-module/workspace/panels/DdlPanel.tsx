import toast from 'react-hot-toast';
import { useAuth } from '../../../../contexts/AuthContext';
import { useTranslation } from '../../../i18n/useTranslation';
import { toolButton } from '../../components/FormStyles';
import React, { useEffect, useRef, useState } from 'react';
import { Copy, Download, Loader2, RefreshCw } from 'lucide-react';
import { copyToClipboard } from '../../../shared/functions/clipboard';
import { errorMessage } from '../../../shared/functions/ErrorMessage';
import { LynxModelerServices } from '../../services/LynxModelerServices';
import type { LynxModel } from '../../../../interfaces/LynxModelerInterfaces';
import SqlEditor, {
  type SqlEditorHandle,
} from '../../../talpadb-module/workspace/query/components/SqlEditor';

const GENERATION_DELAY_MS = 400;

const DdlPanel: React.FC<{ model: LynxModel }> = ({ model }) => {
  const { token } = useAuth();
  const { dictionary, formatMessage } = useTranslation();
  const ddlTexts = dictionary.lynxmodeler.ddl;
  const modelRef = useRef(model);
  const editorRef = useRef<SqlEditorHandle>(null);
  const [sql, setSql] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCount, setErrorCount] = useState(0);
  const [generation, setGeneration] = useState(0);
  modelRef.current = model;

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      LynxModelerServices.generateDdl(token, modelRef.current)
        .then((result) => {
          if (cancelled) return;
          setSql(result.sql);
          setError(null);
          setErrorCount(result.issues.filter((issue) => issue.severity === 'error').length);
        })
        .catch((generationError) => !cancelled && setError(errorMessage(generationError)))
        .finally(() => !cancelled && setLoading(false));
    }, GENERATION_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    token,
    model.name,
    model.types,
    model.tables,
    model.schemas,
    model.dialect,
    model.sequences,
    generation,
  ]);

  useEffect(() => {
    editorRef.current?.setValue(sql);
  }, [sql]);

  const saveFile = async () => {
    if (!token || !sql) return;
    try {
      const fileName = `${model.name.replace(/[\\/:*?"<>|]+/g, '_') || 'model'}.sql`;
      const path = await LynxModelerServices.saveTextFile(token, fileName, sql);
      if (path) toast.success(formatMessage(ddlTexts.exported, { path }));
    } catch (saveError) {
      toast.error(formatMessage(ddlTexts.failed, { error: errorMessage(saveError) }));
    }
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-1 px-3 py-1.5 border-b border-gray-200 dark:border-white/5">
        <span className="px-1 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-zinc-400">
          {ddlTexts.title}
        </span>
        {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-400" />}
        {errorCount > 0 && (
          <span className="ml-2 text-[11px] text-rose-600 dark:text-rose-400">
            {formatMessage(ddlTexts.errorsWarning, { count: errorCount })}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <button
            className={toolButton}
            onClick={() => setGeneration((current) => current + 1)}
            title={ddlTexts.refresh}
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            className={toolButton}
            disabled={!sql}
            onClick={() => copyToClipboard(sql, ddlTexts.copied)}
          >
            <Copy className="w-3.5 h-3.5" /> {ddlTexts.copy}
          </button>
          <button className={toolButton} disabled={!sql} onClick={saveFile}>
            <Download className="w-3.5 h-3.5" /> {ddlTexts.saveFile}
          </button>
        </div>
      </div>
      {error ? (
        <p className="p-4 text-sm text-rose-600 dark:text-rose-400">
          {formatMessage(ddlTexts.failed, { error })}
        </p>
      ) : (
        <div className="flex-1 min-h-0">
          <SqlEditor ref={editorRef} readOnly initialValue={sql} engine={model.dialect} />
        </div>
      )}
    </div>
  );
};

export default DdlPanel;
