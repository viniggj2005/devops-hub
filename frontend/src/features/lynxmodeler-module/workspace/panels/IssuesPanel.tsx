import React from 'react';
import { CircleAlert, CircleCheck, Loader2, TriangleAlert } from 'lucide-react';
import { useTranslation } from '../../../i18n/useTranslation';
import type { ModelIssue } from '../../../../interfaces/LynxModelerInterfaces';
import { countBySeverity, issueLocation, issueMessage } from '../../functions/IssueMessages';

interface IssuesPanelProps {
  validating: boolean;
  issues: ModelIssue[];
  onOpenTarget: (tableName: string | undefined, typeName: string | undefined) => void;
}

const IssuesPanel: React.FC<IssuesPanelProps> = ({ issues, validating, onOpenTarget }) => {
  const { dictionary, formatMessage } = useTranslation();
  const issueTexts = dictionary.lynxmodeler.issues;
  const { errors, warnings } = countBySeverity(issues);
  const sortedIssues = [...issues].sort((first, second) =>
    first.severity === second.severity ? 0 : first.severity === 'error' ? -1 : 1
  );

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-3 px-3 py-2 border-b border-gray-200 dark:border-white/5 text-[11px]">
        <span className="font-bold uppercase tracking-wider text-gray-500 dark:text-zinc-400">
          {issueTexts.title}
        </span>
        <span className="text-rose-600 dark:text-rose-400">
          {formatMessage(issueTexts.errors, { count: errors })}
        </span>
        <span className="text-amber-600 dark:text-amber-400">
          {formatMessage(issueTexts.warnings, { count: warnings })}
        </span>
        {validating && (
          <span className="flex items-center gap-1 text-gray-400">
            <Loader2 className="w-3 h-3 animate-spin" /> {issueTexts.validating}
          </span>
        )}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {sortedIssues.length === 0 ? (
          <p className="flex items-center gap-2 p-4 text-sm text-gray-500 dark:text-zinc-400">
            <CircleCheck className="w-4 h-4 text-emerald-500" /> {issueTexts.none}
          </p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {sortedIssues.map((issue, issueIndex) => {
              const SeverityIcon = issue.severity === 'error' ? CircleAlert : TriangleAlert;
              return (
                <li key={`${issue.code}:${issue.table}:${issue.column}:${issueIndex}`}>
                  <button
                    disabled={!issue.table && !issue.params?.typeName}
                    onClick={() => onOpenTarget(issue.table, issue.params?.typeName)}
                    className="w-full flex items-start gap-2 px-3 py-1.5 text-left text-xs hover:bg-gray-50 dark:hover:bg-white/5 disabled:hover:bg-transparent"
                  >
                    <SeverityIcon
                      className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${issue.severity === 'error' ? 'text-rose-500' : 'text-amber-500'}`}
                    />
                    {issueLocation(issue) && (
                      <span className="shrink-0 font-mono text-gray-500 dark:text-zinc-400">
                        {issueLocation(issue)}
                      </span>
                    )}
                    <span className="text-gray-700 dark:text-zinc-200">
                      {issueMessage(issueTexts.messages, issue, formatMessage)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

export default IssuesPanel;
