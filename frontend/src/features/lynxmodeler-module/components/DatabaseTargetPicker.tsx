import { Loader2, RefreshCw, Server } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { compactInput, iconButton } from './FormStyles';
import { errorMessage } from '../../shared/functions/ErrorMessage';
import { LynxModelerServices } from '../services/LynxModelerServices';
import type { TalpadbConnection } from '../../../interfaces/TalpadbInterfaces';
import { TalpadbServices } from '../../talpadb-module/services/TalpadbServices';
import type { LynxDialect, DatabaseTarget } from '../../../interfaces/LynxModelerInterfaces';

const LAST_TARGET_KEY = 'lynxmodeler.lastTarget';

interface DatabaseTargetPickerProps {
  dialects: LynxDialect[];
  withSchemas?: boolean;
  value: DatabaseTarget | null;
  onChange: (target: DatabaseTarget | null) => void;
}

const dialectOf = (connection: TalpadbConnection): string => connection.engine || 'postgres';

const connectionLabel = (connection: TalpadbConnection) =>
  `${connection.alias || connection.host} (${connection.host}:${connection.port})`;

const readLastTarget = (): DatabaseTarget | null => {
  try {
    const saved = window.localStorage.getItem(LAST_TARGET_KEY);
    return saved ? (JSON.parse(saved) as DatabaseTarget) : null;
  } catch {
    return null;
  }
};

const DatabaseTargetPicker: React.FC<DatabaseTargetPickerProps> = ({
  value,
  dialects,
  withSchemas = false,
  onChange,
}) => {
  const { token } = useAuth();
  const { dictionary, formatMessage } = useTranslation();
  const pickerTexts = dictionary.lynxmodeler.database;
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [schemas, setSchemas] = useState<string[]>([]);
  const [databases, setDatabases] = useState<string[]>([]);
  const [connections, setConnections] = useState<TalpadbConnection[]>([]);
  const dialectKey = dialects.join(',');

  const choose = useCallback(
    (target: DatabaseTarget | null) => {
      if (target) {
        window.localStorage.setItem(LAST_TARGET_KEY, JSON.stringify({ ...target, schemas: [] }));
      }
      onChange(target);
    },
    [onChange]
  );

  const loadConnections = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const allowed = dialectKey.split(',');
      const available = (await TalpadbServices.findAllConnections(token)).filter((connection) =>
        allowed.includes(dialectOf(connection))
      );
      setConnections(available);
      setError(null);
      if (value && available.some((connection) => connection.id === value.connectionId)) return;
      const lastTarget = readLastTarget();
      const remembered = available.find((connection) => connection.id === lastTarget?.connectionId);
      const fallback = remembered ?? available[0];
      choose(
        fallback
          ? {
              schemas: [],
              connectionId: fallback.id,
              database: remembered ? (lastTarget?.database ?? '') : fallback.database,
            }
          : null
      );
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [token, dialectKey, value, choose]);

  useEffect(() => {
    loadConnections().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, dialectKey]);

  const connection = connections.find((candidate) => candidate.id === value?.connectionId);

  useEffect(() => {
    if (!token || !connection) {
      setDatabases([]);
      return;
    }
    if (dialectOf(connection) !== 'postgres') {
      setDatabases([connection.database]);
      return;
    }
    let cancelled = false;
    TalpadbServices.listDatabases(token, connection.id)
      .then((list) => {
        if (cancelled) return;
        setDatabases(
          list.filter((database) => database.allowConnect).map((database) => database.name)
        );
      })
      .catch(() => !cancelled && setDatabases([connection.database]));
    return () => {
      cancelled = true;
    };
  }, [token, connection]);

  const targetKey = value ? `${value.connectionId}:${value.database}` : '';

  useEffect(() => {
    if (!withSchemas || !token || !value) {
      setSchemas([]);
      return;
    }
    let cancelled = false;
    LynxModelerServices.listDatabaseSchemas(token, value)
      .then((list) => {
        if (cancelled) return;
        setSchemas(list);
        onChange({ ...value, schemas: list });
      })
      .catch((schemaError) => !cancelled && setError(errorMessage(schemaError)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withSchemas, token, targetKey]);

  const toggleSchema = (schema: string) => {
    if (!value) return;
    const selected = value.schemas.includes(schema)
      ? value.schemas.filter((candidate) => candidate !== schema)
      : [...value.schemas, schema];
    onChange({ ...value, schemas: selected });
  };

  if (!loading && connections.length === 0) {
    return (
      <p className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
        <Server className="w-3.5 h-3.5" />
        {error ??
          formatMessage(pickerTexts.noConnections, {
            dialect: dialects
              .map((dialect) => dictionary.lynxmodeler.dialects[dialect])
              .join(' / '),
          })}
      </p>
    );
  }

  const databaseOptions =
    value?.database && !databases.includes(value.database)
      ? [value.database, ...databases]
      : databases;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Server className="w-3.5 h-3.5 text-gray-400" />
        <select
          title={pickerTexts.connection}
          value={value?.connectionId ?? ''}
          className={`${compactInput} !w-auto min-w-[220px] max-w-[320px]`}
          onChange={(event) => {
            const selected = connections.find(
              (candidate) => candidate.id === Number(event.target.value)
            );
            choose(
              selected
                ? { connectionId: selected.id, database: selected.database, schemas: [] }
                : null
            );
          }}
        >
          {connections.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {connectionLabel(candidate)}
            </option>
          ))}
        </select>
        <select
          title={pickerTexts.database}
          value={value?.database ?? ''}
          disabled={!value}
          className={`${compactInput} !w-auto min-w-[160px] max-w-[240px] font-mono`}
          onChange={(event) =>
            value && choose({ ...value, database: event.target.value, schemas: [] })
          }
        >
          {databaseOptions.map((database) => (
            <option key={database} value={database}>
              {database}
            </option>
          ))}
        </select>
        <button
          className={iconButton}
          title={pickerTexts.reload}
          onClick={() => loadConnections().catch(() => undefined)}
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
      {withSchemas && schemas.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-700 dark:text-zinc-300">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            {pickerTexts.schemas}
          </span>
          {schemas.map((schema) => (
            <label key={schema} className="flex items-center gap-1.5 font-mono">
              <input
                type="checkbox"
                className="accent-indigo-600"
                checked={value?.schemas.includes(schema) ?? false}
                onChange={() => toggleSchema(schema)}
              />
              {schema}
            </label>
          ))}
        </div>
      )}
      {error && connections.length > 0 && (
        <p className="text-[11px] text-rose-600 dark:text-rose-400">{error}</p>
      )}
    </div>
  );
};

export default DatabaseTargetPicker;
