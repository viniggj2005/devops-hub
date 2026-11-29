import React from 'react';
import { CircleCheck, CircleX, X } from 'lucide-react';
import { useTranslation } from '../../../i18n/useTranslation';
import type { ApplyResult } from '../../../../interfaces/LynxModelerInterfaces';

interface ApplyResultPanelProps {
  result: ApplyResult;
  onDismiss: () => void;
}

const ApplyResultPanel: React.FC<ApplyResultPanelProps> = ({ result, onDismiss }) => {
  const { dictionary, formatMessage } = useTranslation();
  const databaseTexts = dictionary.lynxmodeler.database;
  const failed = Boolean(result.error);

  return (
    <div
      className={`relative m-2 p-2.5 pr-8 rounded-lg border text-xs space-y-1.5 ${
        failed
          ? 'border-rose-500/30 bg-rose-500/5 text-rose-700 dark:text-rose-300'
          : 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
      }`}
    >
      <button
        onClick={onDismiss}
        title={databaseTexts.dismiss}
        className="absolute top-2 right-2 p-0.5 rounded opacity-60 hover:opacity-100"
      >
        <X className="w-3.5 h-3.5" />
      </button>
      <p className="flex items-center gap-1.5 font-semibold">
        {failed ? <CircleX className="w-3.5 h-3.5" /> : <CircleCheck className="w-3.5 h-3.5" />}
        {failed
          ? formatMessage(
              result.transactional ? databaseTexts.failedRolledBack : databaseTexts.failedPartial,
              { executed: result.executed, total: result.statements }
            )
          : formatMessage(databaseTexts.resultOk, { executed: result.executed })}
      </p>
      {failed && (
        <>
          <p className="font-mono text-[11px] break-words">{result.error}</p>
          {result.failedSql && (
            <pre className="max-h-28 overflow-auto p-2 rounded bg-black/5 dark:bg-black/30 font-mono text-[11px] text-gray-700 dark:text-zinc-300 whitespace-pre-wrap">
              {result.failedSql}
            </pre>
          )}
        </>
      )}
    </div>
  );
};

export default ApplyResultPanel;
