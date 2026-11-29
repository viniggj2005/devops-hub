import type { Dictionary } from '../../i18n/Languages';
import type { ModelIssue } from '../../../interfaces/LynxModelerInterfaces';

type IssueTemplates = Dictionary['lynxmodeler']['issues']['messages'];

type FormatMessage = (
  template: string,
  params: Record<string, string | number | null | undefined>
) => string;

export const issueMessage = (
  templates: IssueTemplates,
  issue: ModelIssue,
  formatMessage: FormatMessage
) => {
  const template = templates[issue.code as keyof IssueTemplates];
  if (!template) return issue.code;
  return formatMessage(template, { table: issue.table, column: issue.column, ...issue.params });
};

export const issueLocation = (issue: ModelIssue) =>
  [issue.table || issue.params?.typeName, issue.column].filter(Boolean).join('.');

export const countBySeverity = (issues: ModelIssue[]) => ({
  errors: issues.filter((issue) => issue.severity === 'error').length,
  warnings: issues.filter((issue) => issue.severity === 'warning').length,
});
