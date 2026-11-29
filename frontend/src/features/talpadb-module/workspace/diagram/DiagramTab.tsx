import toast from 'react-hot-toast';
import { useTalpadbStore } from '../../TalpadbStore';
import { useAuth } from '../../../../contexts/AuthContext';
import { useTranslation } from '../../../i18n/useTranslation';
import { currentDictionary } from '../../../i18n/TranslateError';
import { Loader2, RefreshCw, TriangleAlert } from 'lucide-react';
import { errorMessage } from '../../functions/TreatmentFunctions';
import { TalpadbServices } from '../../services/TalpadbServices';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkspaceTab } from '../../../../interfaces/TalpadbInterfaces';
import DiagramCanvas from '../../../shared/diagram/components/DiagramCanvas';
import { DiagramNode, parseSavedLayout } from '../../../shared/diagram/functions/DiagramLayout';
import type { DatabaseDiagram, SavedDiagramLayout } from '../../../../interfaces/DiagramInterfaces';

interface LoadedDiagram {
  diagram: DatabaseDiagram;
  layout: SavedDiagramLayout | null;
}

const toolButton =
  'h-8 flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold text-gray-600 dark:text-zinc-300 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors disabled:opacity-40';

const DiagramTab: React.FC<{ tab: WorkspaceTab }> = ({ tab }) => {
  const { token } = useAuth();
  const { dictionary, formatMessage } = useTranslation();
  const diagramTexts = dictionary.talpadb.diagram;
  const openTab = useTalpadbStore((state) => state.openTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);
  const [loaded, setLoaded] = useState<LoadedDiagram | null>(null);
  const schema = tab.schema ?? '';

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const isFirstLoad = !hasLoadedRef.current;
      const [diagram, savedLayout] = await Promise.all([
        TalpadbServices.getDatabaseDiagram(token, tab.connectionId, tab.database, schema),
        isFirstLoad ? TalpadbServices.getDiagramLayout(token, tab.connectionId, tab.database, schema).catch(() => '') : Promise.resolve(''),
      ]);
      hasLoadedRef.current = true;
      setLoaded((current) => ({ diagram, layout: current ? current.layout : parseSavedLayout(savedLayout) }));
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [token, tab.connectionId, tab.database, schema]);

  useEffect(() => {
    load();
  }, [load]);

  const persistLayout = useCallback(
    (layout: SavedDiagramLayout) => {
      if (!token) return;
      TalpadbServices.saveDiagramLayout(token, tab.connectionId, tab.database, schema, layout).catch((saveError) =>
        toast.error(formatMessage(currentDictionary().talpadb.diagram.layoutNotSaved, { error: errorMessage(saveError) }))
      );
    },
    [token, tab.connectionId, tab.database, schema, formatMessage]
  );

  const openProperties = useCallback(
    (node: DiagramNode) =>
      openTab({
        key: `table:${tab.connectionId}:${tab.database}:${node.table.schema}:${node.table.name}`,
        type: 'table',
        title: node.table.name,
        connectionId: tab.connectionId,
        connectionName: tab.connectionName,
        database: tab.database,
        schema: node.table.schema,
        objectName: node.table.name,
      }),
    [openTab, tab.connectionId, tab.connectionName, tab.database]
  );

  const exportSvg = async (markup: string) => {
    if (!token) return;
    try {
      const fileName = `${tab.title.replace(/[\\/:*?"<>|]+/g, '_')}.svg`;
      const path = await TalpadbServices.saveTextFile(token, fileName, markup);
      if (path) toast.success(formatMessage(dictionary.diagram.exported, { path }));
    } catch (exportError) {
      toast.error(formatMessage(dictionary.diagram.exportFailed, { error: errorMessage(exportError) }));
    }
  };

  if (loading && !loaded) {
    return (
      <div className="h-full flex items-center justify-center gap-2 text-sm text-gray-400">
        <Loader2 className="w-4 h-4 animate-spin" /> {diagramTexts.loading}
      </div>
    );
  }

  if (!loaded) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="text-sm text-rose-600 dark:text-rose-400 max-w-lg break-words">{error}</p>
        <button onClick={load} className="px-4 py-2 rounded-xl bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 text-sm font-semibold">
          {dictionary.talpadb.common.retry}
        </button>
      </div>
    );
  }

  return (
    <DiagramCanvas
      canvasId={tab.id}
      moduleName="talpadb"
      diagram={loaded.diagram}
      helpText={diagramTexts.help}
      initialLayout={loaded.layout}
      emptyText={tab.schema ? formatMessage(diagramTexts.noTablesInSchema, { schema: tab.schema }) : diagramTexts.noTablesInDatabase}
      onExportSvg={exportSvg}
      onOpenTable={openProperties}
      onLayoutChange={persistLayout}
      toolbarStart={
        loaded.diagram.truncated && (
          <span title={diagramTexts.truncatedHint} className="flex items-center gap-1 px-2 text-xs text-amber-600 dark:text-amber-400">
            <TriangleAlert className="w-3.5 h-3.5" /> {diagramTexts.truncated}
          </span>
        )
      }
      toolbarEnd={
        <button onClick={load} disabled={loading} className={toolButton} title={diagramTexts.reloadHint}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      }
    />
  );
};

export default DiagramTab;
