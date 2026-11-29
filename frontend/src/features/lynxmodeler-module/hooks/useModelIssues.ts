import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { LynxModelerServices } from '../services/LynxModelerServices';
import type { LynxModel, ModelIssue } from '../../../interfaces/LynxModelerInterfaces';

const VALIDATION_DELAY_MS = 500;

export const useModelIssues = (model: LynxModel | null) => {
  const { token } = useAuth();
  const modelRef = useRef(model);
  const [issues, setIssues] = useState<ModelIssue[]>([]);
  const [validating, setValidating] = useState(false);
  const types = model?.types;
  const tables = model?.tables;
  const dialect = model?.dialect;
  modelRef.current = model;

  useEffect(() => {
    const currentModel = modelRef.current;
    if (!token || !currentModel || !tables || !dialect) {
      setIssues([]);
      return;
    }
    let cancelled = false;
    setValidating(true);
    const timer = window.setTimeout(() => {
      LynxModelerServices.validateModel(token, currentModel)
        .then((result) => !cancelled && setIssues(result))
        .catch(() => !cancelled && setIssues([]))
        .finally(() => !cancelled && setValidating(false));
    }, VALIDATION_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [token, types, tables, dialect]);

  return { issues, validating };
};
