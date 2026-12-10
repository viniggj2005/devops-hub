export type ToolStatusTone = 'empty' | 'valid' | 'warning' | 'invalid';

export const toolPanelHeaderClass = 'flex items-center justify-between gap-2 min-h-[32px]';

export const toolPanelTitleClass = 'text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-zinc-400';

export const toolActionButtonClass = 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-gray-600 dark:text-zinc-300 transition-colors hover:bg-gray-200 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent';

export const toolStatusContainerClasses: Record<ToolStatusTone, string> = {
  empty: 'border-gray-200 dark:border-white/10',
  valid: 'border-emerald-500/30 bg-emerald-500/5',
  invalid: 'border-red-500/30 bg-red-500/5',
  warning: 'border-amber-500/30 bg-amber-500/5',
};
