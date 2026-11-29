export const fieldLabel =
  'block text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-zinc-400 mb-1';

export const inputField =
  'w-full h-8 px-2.5 rounded-lg text-xs outline-none border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-gray-800 dark:text-zinc-200 placeholder:text-gray-400 focus:border-indigo-500 transition-colors';

export const compactInput =
  'w-full h-7 px-2 rounded-md text-xs outline-none border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-gray-800 dark:text-zinc-200 placeholder:text-gray-400 focus:border-indigo-500 transition-colors';

export const toolButton =
  'h-8 flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold text-gray-600 dark:text-zinc-300 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors disabled:opacity-40 disabled:hover:bg-transparent';

export const iconButton =
  'h-7 w-7 flex items-center justify-center rounded-md text-gray-400 hover:text-gray-700 dark:hover:text-zinc-200 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors disabled:opacity-30 disabled:hover:bg-transparent';

export const primaryButton =
  'h-9 flex items-center justify-center gap-2 px-4 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-lg shadow-indigo-500/20 transition-colors disabled:opacity-50';

export const toggleChip = (active: boolean) =>
  `h-7 min-w-[28px] px-1.5 rounded-md text-[10px] font-bold transition-colors ${
    active
      ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-500/30'
      : 'text-gray-400 hover:text-gray-700 dark:text-zinc-500 dark:hover:text-zinc-300 hover:bg-gray-100 dark:hover:bg-white/10'
  }`;

export const secondaryButton =
  'h-8 flex items-center justify-center gap-1.5 px-3 rounded-lg text-xs font-semibold border border-gray-200 dark:border-white/10 text-gray-700 dark:text-zinc-200 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors disabled:opacity-40';

export const dangerButton =
  'h-8 flex items-center justify-center gap-1.5 px-3 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors disabled:opacity-40';

export const accentLink =
  'h-7 flex items-center gap-1.5 px-2 rounded-md text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 transition-colors disabled:opacity-40';

export const sectionTitle =
  'text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-zinc-400';

export const cardClass =
  'p-2.5 rounded-lg border border-gray-200 dark:border-white/5 bg-gray-50/60 dark:bg-white/[0.02] space-y-2';

export const tabButton = (active: boolean) =>
  `h-9 flex items-center gap-1.5 px-3 -mb-px border-b-2 text-xs font-semibold transition-colors ${
    active
      ? 'border-indigo-500 text-indigo-700 dark:text-indigo-300'
      : 'border-transparent text-gray-500 hover:text-gray-800 dark:text-zinc-400 dark:hover:text-zinc-200'
  }`;

export const segmentButton = (active: boolean) =>
  `h-7 flex-1 flex items-center justify-center px-3 rounded-md text-xs font-semibold transition-colors ${
    active
      ? 'bg-white dark:bg-zinc-800 shadow-sm text-indigo-700 dark:text-indigo-300'
      : 'text-gray-500 hover:text-gray-800 dark:text-zinc-400 dark:hover:text-zinc-200'
  }`;
