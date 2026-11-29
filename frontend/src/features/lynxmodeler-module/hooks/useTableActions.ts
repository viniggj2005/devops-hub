import { useCallback, useMemo } from 'react';
import { createSeed } from './useWindowDraft';
import { useLynxModelerStore } from '../LynxModelerStore';
import { useTranslation } from '../../i18n/useTranslation';
import { createUserType } from '../functions/TypeEditing';
import { tableWindow, typesWindow } from '../functions/EditorWindows';
import type { DiagramPoint } from '../../../interfaces/DiagramInterfaces';
import { useConfirmToast } from '../../shared/components/toasts/ConfirmToast';
import type { ModelTable, UserTypeKind } from '../../../interfaces/LynxModelerInterfaces';
import {
  addTableAt,
  removeTable,
  createColumn,
  replaceTable,
  duplicateTable,
} from '../functions/ModelEditing';

export const useTableActions = () => {
  const confirmToast = useConfirmToast();
  const { dictionary, formatMessage } = useTranslation();
  const workspaceTexts = dictionary.lynxmodeler.workspace;

  const createTable = useCallback((point: DiagramPoint | null, schema?: string) => {
    const { model, openWindow } = useLynxModelerStore.getState();
    if (!model) return;
    const { seed, created } = createSeed(model, (current) => {
      const result = addTableAt(current, point, schema);
      return { model: result.model, created: result.table };
    });
    openWindow(tableWindow(created.id, 'columns', seed));
  }, []);

  const duplicate = useCallback((tableId: string) => {
    const { model, openWindow } = useLynxModelerStore.getState();
    if (!model || !duplicateTable(model, tableId)) return;
    const { seed, created } = createSeed(model, (current) => {
      const result = duplicateTable(current, tableId);
      return result
        ? { model: result.model, created: result.table.id }
        : { model: current, created: tableId };
    });
    openWindow(tableWindow(created, 'columns', seed));
  }, []);

  const appendColumn = useCallback((tableId: string) => {
    const { model, openWindow } = useLynxModelerStore.getState();
    if (!model) return;
    const { seed } = createSeed(model, (current) => {
      const table = current.tables.find((candidate) => candidate.id === tableId);
      return {
        created: null,
        model: table
          ? replaceTable(current, {
              ...table,
              columns: [...table.columns, createColumn(table, current.dialect)],
            })
          : current,
      };
    });
    openWindow(tableWindow(tableId, 'columns', seed));
  }, []);

  const createType = useCallback((kind: UserTypeKind) => {
    const { model, openWindow } = useLynxModelerStore.getState();
    if (!model) return;
    const { seed, created } = createSeed(model, (current) => {
      const result = createUserType(current, kind);
      return { model: result.model, created: result.userType.id };
    });
    openWindow(typesWindow(created, seed));
  }, []);

  const deleteTable = useCallback(
    (table: ModelTable) =>
      confirmToast({
        id: `lynxmodeler-delete-${table.id}`,
        title: workspaceTexts.deleteTableTitle,
        message: formatMessage(workspaceTexts.deleteTableMessage, { table: table.name }),
        onConfirm: () => {
          const { applyChange, selectTable, closeWindow, selectedTableId } =
            useLynxModelerStore.getState();
          applyChange((current) => removeTable(current, table.id));
          closeWindow(tableWindow(table.id).id);
          if (selectedTableId === table.id) selectTable(null);
        },
      }),
    [confirmToast, formatMessage, workspaceTexts]
  );

  return useMemo(
    () => ({ createTable, duplicate, appendColumn, createType, deleteTable }),
    [createTable, duplicate, appendColumn, createType, deleteTable]
  );
};
