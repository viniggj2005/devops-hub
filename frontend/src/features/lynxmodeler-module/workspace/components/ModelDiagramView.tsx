import toast from 'react-hot-toast';
import { useAuth } from '../../../../contexts/AuthContext';
import { useLynxModelerStore } from '../../LynxModelerStore';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from '../../../i18n/useTranslation';
import { removeRelation } from '../../functions/ModelEditing';
import { tablesInSchema } from '../../functions/SchemaEditing';
import { errorMessage } from '../../../shared/functions/ErrorMessage';
import { LynxModelerServices } from '../../services/LynxModelerServices';
import { tableKey } from '../../../shared/diagram/functions/DiagramLayout';
import DiagramCanvas from '../../../shared/diagram/components/DiagramCanvas';
import type { DiagramNode } from '../../../shared/diagram/functions/DiagramLayout';
import { useGeneralConfigsStore } from '../../../settings/store/GeneralConfigsStore';
import type { ContextMenuItem } from '../../../shared/components/menus/AccentContextMenu';
import type { LynxModel, ModelTable } from '../../../../interfaces/LynxModelerInterfaces';
import { foreignKeyWindow, relationWindow, tableWindow } from '../../functions/EditorWindows';
import type {
  DiagramNote,
  DiagramPoint,
  DiagramRelation,
  DiagramRelationLabel,
} from '../../../../interfaces/DiagramInterfaces';
import {
  tableKeyOf,
  updateRelation,
  canvasPositions,
  tablesToDiagram,
  canvasLayoutToModel,
  modelToCanvasLayout,
} from '../../functions/ModelDiagram';

const LAYOUT_DELAY_MS = 150;
const NEW_TABLE_OFFSET = { x: 85, y: 20 };

interface ModelDiagramViewProps {
  model: LynxModel;
  sessionId: number;
  schema: string | null;
  selectedTableId: string | null;
  onCreateTable: (point: DiagramPoint) => void;
  onSelectTable: (tableId: string | null) => void;
  tableMenuItems: (table: ModelTable) => ContextMenuItem[];
  canvasMenuItems: (point: DiagramPoint) => ContextMenuItem[];
  relationMenuItems: (table: ModelTable, foreignKeyName: string) => ContextMenuItem[];
}

const ModelDiagramView: React.FC<ModelDiagramViewProps> = ({
  model,
  schema,
  sessionId,
  onSelectTable,
  onCreateTable,
  tableMenuItems,
  selectedTableId,
  canvasMenuItems,
  relationMenuItems,
}) => {
  const { token } = useAuth();
  const { dictionary, formatMessage } = useTranslation();
  const workspaceTexts = dictionary.lynxmodeler.workspace;
  const linking = useLynxModelerStore((state) => state.linking);
  const { tables, layout } = model;
  const [initialLayout] = useState(() => modelToCanvasLayout(model));
  const visibleTables = useMemo(() => tablesInSchema(tables, schema), [tables, schema]);
  const diagram = useMemo(() => tablesToDiagram(visibleTables), [visibleTables]);
  const placements = useMemo(
    () => canvasPositions(visibleTables, layout.positions),
    [visibleTables, layout.positions]
  );
  const tableByKey = useMemo(
    () => new Map(visibleTables.map((table) => [tableKeyOf(table), table])),
    [visibleTables]
  );
  const selectedTable = visibleTables.find((table) => table.id === selectedTableId);
  const linkSource = linking ? tables.find((table) => table.id === linking.sourceTableId) : null;
  const linkHint =
    linking && linkSource
      ? formatMessage(workspaceTexts.linkHints[linking.kind], { table: linkSource.name })
      : undefined;

  const handleLinkTarget = useCallback(
    (node: DiagramNode) => {
      const {
        linking: current,
        cancelLinking,
        openWindow,
        selectTable,
      } = useLynxModelerStore.getState();
      const target = tableByKey.get(node.key);
      cancelLinking();
      if (!current || !target) return;
      const relationContent =
        current.kind === 'manyToMany'
          ? relationWindow(current.sourceTableId, current.kind, target.id)
          : relationWindow(target.id, current.kind, current.sourceTableId);
      selectTable(target.id);
      openWindow(relationContent);
    },
    [tableByKey]
  );

  const handleLinkCancel = useCallback(() => useLynxModelerStore.getState().cancelLinking(), []);

  const handleEdgeDoubleClick = useCallback(
    (relation: DiagramRelation) => {
      const table = tableByKey.get(tableKey(relation.sourceSchema, relation.sourceTable));
      if (table)
        useLynxModelerStore.getState().openWindow(foreignKeyWindow(table.id, relation.name));
    },
    [tableByKey]
  );

  const handleEdgeDelete = useCallback(
    (relation: DiagramRelation) => {
      const table = tableByKey.get(tableKey(relation.sourceSchema, relation.sourceTable));
      if (!table) return;
      useLynxModelerStore
        .getState()
        .applyChange((current) => removeRelation(current, table.id, relation.name));
    },
    [tableByKey]
  );

  const handleLayoutChange = useCallback(
    (canvasLayout: Parameters<typeof canvasLayoutToModel>[1]) => {
      const { model: currentModel, updateLayout } = useLynxModelerStore.getState();
      if (!currentModel) return;
      const shownTables = tablesInSchema(currentModel.tables, schema);
      updateLayout(canvasLayoutToModel(currentModel, canvasLayout, shownTables));
    },
    [schema]
  );

  const handleNotesChange = useCallback(
    (notes: DiagramNote[]) =>
      useLynxModelerStore.getState().applyChange((current) => ({ ...current, notes })),
    []
  );

  const handleRelationLabelChange = useCallback(
    (relation: DiagramRelation, label: DiagramRelationLabel | null) => {
      const table = tableByKey.get(tableKey(relation.sourceSchema, relation.sourceTable));
      if (!table) return;
      useLynxModelerStore
        .getState()
        .applyChange((current) => updateRelation(current, table.id, relation.name, { label }));
    },
    [tableByKey]
  );

  const handleRelationColorChange = useCallback(
    (relation: DiagramRelation, color: string | null) => {
      const table = tableByKey.get(tableKey(relation.sourceSchema, relation.sourceTable));
      if (!table) return;
      useLynxModelerStore
        .getState()
        .applyChange((current) =>
          updateRelation(current, table.id, relation.name, { color: color ?? undefined })
        );
    },
    [tableByKey]
  );

  const diagramColors = useGeneralConfigsStore((state) => state.lynxModelerColors);
  const paletteOverrides = useMemo(
    () => ({
      ...(diagramColors.enabled ? diagramColors.colors : {}),
      ...(model.edgeColor ? { edge: model.edgeColor } : {}),
    }),
    [diagramColors, model.edgeColor]
  );

  const handleSelect = useCallback(
    (key: string | null) => onSelectTable(key ? (tableByKey.get(key)?.id ?? null) : null),
    [onSelectTable, tableByKey]
  );

  const handleOpen = useCallback(
    (node: DiagramNode) => {
      const table = tableByKey.get(node.key);
      if (table) useLynxModelerStore.getState().openWindow(tableWindow(table.id));
    },
    [tableByKey]
  );

  const handleCreate = useCallback(
    (point: DiagramPoint) =>
      onCreateTable({
        x: Math.round(point.x - NEW_TABLE_OFFSET.x),
        y: Math.round(point.y - NEW_TABLE_OFFSET.y),
      }),
    [onCreateTable]
  );

  const nodeMenuItems = useCallback(
    (node: DiagramNode) => {
      const table = tableByKey.get(node.key);
      return table ? tableMenuItems(table) : [];
    },
    [tableByKey, tableMenuItems]
  );

  const canvasMenu = useCallback(
    (point: DiagramPoint) =>
      canvasMenuItems({
        x: Math.round(point.x - NEW_TABLE_OFFSET.x),
        y: Math.round(point.y - NEW_TABLE_OFFSET.y),
      }),
    [canvasMenuItems]
  );

  const edgeMenuItems = useCallback(
    (relation: DiagramRelation) => {
      const table = tableByKey.get(tableKey(relation.sourceSchema, relation.sourceTable));
      return table ? relationMenuItems(table, relation.name) : [];
    },
    [tableByKey, relationMenuItems]
  );

  const exportSvg = async (markup: string) => {
    if (!token) return;
    try {
      const fileName = `${model.name.replace(/[\\/:*?"<>|]+/g, '_') || 'model'}.svg`;
      const path = await LynxModelerServices.saveTextFile(token, fileName, markup);
      if (path) toast.success(formatMessage(dictionary.diagram.exported, { path }));
    } catch (exportError) {
      toast.error(
        formatMessage(dictionary.diagram.exportFailed, { error: errorMessage(exportError) })
      );
    }
  };

  return (
    <DiagramCanvas
      diagram={diagram}
      refitOnChange={false}
      placements={placements}
      moduleName="lynxmodeler"
      canvasMenuTitle={model.name}
      helpText={workspaceTexts.help}
      initialLayout={initialLayout}
      layoutDelayMs={LAYOUT_DELAY_MS}
      emptyText={
        schema ? formatMessage(workspaceTexts.emptySchema, { schema }) : workspaceTexts.emptyModel
      }
      canvasId={`lynxmodeler-${sessionId}`}
      selectedTableKey={selectedTable ? tableKeyOf(selectedTable) : null}
      linkHint={linkHint}
      linkSourceKey={linkSource ? tableKeyOf(linkSource) : null}
      onLinkCancel={handleLinkCancel}
      onLinkTarget={handleLinkTarget}
      onEdgeDelete={handleEdgeDelete}
      onEdgeDoubleClick={handleEdgeDoubleClick}
      onOpenTable={handleOpen}
      onExportSvg={exportSvg}
      onSelectTable={handleSelect}
      canvasMenuItems={canvasMenu}
      edgeMenuItems={edgeMenuItems}
      tableMenuItems={nodeMenuItems}
      onCanvasDoubleClick={handleCreate}
      onLayoutChange={handleLayoutChange}
      notes={model.notes}
      onNotesChange={handleNotesChange}
      onRelationLabelChange={handleRelationLabelChange}
      onRelationColorChange={handleRelationColorChange}
      paletteOverrides={paletteOverrides}
    />
  );
};

export default ModelDiagramView;
