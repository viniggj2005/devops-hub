import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { LynxModelerServices } from '../services/LynxModelerServices';
import type {
  ModelIndex,
  ModelTable,
  LynxDialect,
} from '../../../interfaces/LynxModelerInterfaces';

const PREVIEW_DELAY_MS = 250;

export const useIndexPreview = (dialect: LynxDialect, table: ModelTable, index: ModelIndex) => {
  const { token } = useAuth();
  const tableRef = useRef(table);
  const indexRef = useRef(index);
  const [preview, setPreview] = useState('');
  tableRef.current = table;
  indexRef.current = index;
  const previewKey = JSON.stringify([
    table.name,
    table.schema,
    table.columns.map((column) => column.name),
    index,
  ]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      LynxModelerServices.previewIndex(token, dialect, tableRef.current, indexRef.current)
        .then((statement) => !cancelled && setPreview(statement))
        .catch(() => !cancelled && setPreview(''));
    }, PREVIEW_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [token, dialect, previewKey]);

  return preview;
};
