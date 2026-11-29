import type { AccentFamily } from '../../../interfaces/GeneralConfigsInterfaces';

export interface AccentClasses {
  softButton: string;
  menuHover: string;
  focusBorder: string;
  toggleActive: string;
  segmentActive: string;
}

export const accentClasses: Record<AccentFamily, AccentClasses> = {
  blue: {
    focusBorder: 'focus:border-blue-500',
    segmentActive: 'text-blue-600 dark:text-blue-400',
    softButton: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
    toggleActive: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
    menuHover: 'hover:bg-blue-500/10 hover:text-blue-700 dark:hover:text-blue-300',
  },
  cyan: {
    focusBorder: 'focus:border-cyan-500',
    segmentActive: 'text-cyan-600 dark:text-cyan-400',
    softButton: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
    toggleActive: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
    menuHover: 'hover:bg-cyan-500/10 hover:text-cyan-700 dark:hover:text-cyan-300',
  },
  amber: {
    focusBorder: 'focus:border-amber-500',
    segmentActive: 'text-amber-600 dark:text-amber-400',
    softButton: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    toggleActive: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    menuHover: 'hover:bg-amber-500/10 hover:text-amber-700 dark:hover:text-amber-300',
  },
  indigo: {
    focusBorder: 'focus:border-indigo-500',
    segmentActive: 'text-indigo-600 dark:text-indigo-400',
    softButton: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
    toggleActive: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
    menuHover: 'hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-300',
  },
  purple: {
    focusBorder: 'focus:border-purple-500',
    segmentActive: 'text-purple-600 dark:text-purple-400',
    softButton: 'bg-purple-500/10 text-purple-700 dark:text-purple-300',
    toggleActive: 'bg-purple-500/10 text-purple-700 dark:text-purple-300',
    menuHover: 'hover:bg-purple-500/10 hover:text-purple-700 dark:hover:text-purple-300',
  },
  emerald: {
    focusBorder: 'focus:border-emerald-500',
    segmentActive: 'text-emerald-600 dark:text-emerald-400',
    softButton: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    toggleActive: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    menuHover: 'hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-300',
  },
};
