import React from 'react';
import { CircleAlert, TriangleAlert } from 'lucide-react';
import { useTranslation } from '../../../i18n/useTranslation';
import { issueLocation, issueMessage } from '../../functions/IssueMessages';
import type { ModelIssue } from '../../../../interfaces/LynxModelerInterfaces';

const IssueList: React.FC<{ issues: ModelIssue[] }> = ({ issues }) => {
  const { dictionary, formatMessage } = useTranslation();
  const templates = dictionary.lynxmodeler.issues.messages;

  return (
    <ul className="max-h-[50vh] overflow-y-auto rounded-xl border border-gray-200 dark:border-white/10 divide-y divide-gray-100 dark:divide-white/5">
      {issues.map((issue, issueIndex) => {
        const SeverityIcon = issue.severity === 'error' ? CircleAlert : TriangleAlert;
        return (
          <li
            key={`${issue.code}:${issueIndex}`}
            className="flex items-start gap-2 px-3 py-2 text-xs"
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
              {issueMessage(templates, issue, formatMessage)}
            </span>
          </li>
        );
      })}
    </ul>
  );
};

export default IssueList;
