import type { DiagramBadge } from '../functions/DiagramLayout';
import type { DiagramNoteColor } from '../../../../interfaces/DiagramInterfaces';
import { customThemeShades } from '../../../settings/functions/CustomThemePalette';
import type { AccentFamily, CustomThemeColors } from '../../../../interfaces/GeneralConfigsInterfaces';

export interface NoteColors {
  fill: string;
  text: string;
  border: string;
}

export const noteColorOptions: DiagramNoteColor[] = ['yellow', 'blue', 'green', 'pink', 'gray'];

export const noteColors: Record<DiagramNoteColor, NoteColors> = {
  gray: { fill: '#f4f4f5', text: '#18181b', border: '#a1a1aa' },
  blue: { fill: '#dbeafe', text: '#172554', border: '#60a5fa' },
  pink: { fill: '#fce7f3', text: '#500724', border: '#f472b6' },
  green: { fill: '#dcfce7', text: '#052e16', border: '#4ade80' },
  yellow: { fill: '#fef9c3', text: '#422006', border: '#eab308' },
};

export interface BadgeColors {
  fill: string;
  text: string;
}

export interface DiagramPalette {
  dot: string;
  labelFill: string;
  labelText: string;
  labelBorder: string;
  node: string;
  text: string;
  edge: string;
  muted: string;
  canvas: string;
  border: string;
  accent: string;
  header: string;
  headerText: string;
  partitionedHeader: string;
  badges: Record<DiagramBadge, BadgeColors>;
}

type AccentTones = Pick<DiagramPalette, 'edge' | 'accent' | 'header' | 'partitionedHeader'>;

const accentTones: Record<AccentFamily, Record<'light' | 'dark', AccentTones>> = {
  blue: {
    light: { edge: '#2563eb', accent: '#3b82f6', header: '#2563eb', partitionedHeader: '#4f46e5' },
    dark: { edge: '#60a5fa', accent: '#60a5fa', header: '#1d4ed8', partitionedHeader: '#4338ca' },
  },
  cyan: {
    light: { edge: '#0891b2', accent: '#06b6d4', header: '#0891b2', partitionedHeader: '#2563eb' },
    dark: { edge: '#22d3ee', accent: '#22d3ee', header: '#0e7490', partitionedHeader: '#1d4ed8' },
  },
  amber: {
    light: { edge: '#d97706', accent: '#f59e0b', header: '#d97706', partitionedHeader: '#ea580c' },
    dark: { edge: '#fbbf24', accent: '#fbbf24', header: '#b45309', partitionedHeader: '#c2410c' },
  },
  indigo: {
    light: { edge: '#4f46e5', accent: '#6366f1', header: '#4f46e5', partitionedHeader: '#7c3aed' },
    dark: { edge: '#818cf8', accent: '#818cf8', header: '#4338ca', partitionedHeader: '#6d28d9' },
  },
  purple: {
    light: { edge: '#9333ea', accent: '#a855f7', header: '#9333ea', partitionedHeader: '#4f46e5' },
    dark: { edge: '#c084fc', accent: '#c084fc', header: '#7e22ce', partitionedHeader: '#4338ca' },
  },
  emerald: {
    light: { edge: '#059669', accent: '#10b981', header: '#059669', partitionedHeader: '#0d9488' },
    dark: { edge: '#34d399', accent: '#34d399', header: '#047857', partitionedHeader: '#0f766e' },
  },
};

const labelColors = {
  labelFill: noteColors.yellow.fill,
  labelText: noteColors.yellow.text,
  labelBorder: noteColors.yellow.border,
};

export const relationColorOptions: { key: RelationColorKey; value: string }[] = [
  { key: 'red', value: '#ef4444' },
  { key: 'orange', value: '#f97316' },
  { key: 'yellow', value: '#eab308' },
  { key: 'green', value: '#22c55e' },
  { key: 'teal', value: '#14b8a6' },
  { key: 'blue', value: '#3b82f6' },
  { key: 'purple', value: '#8b5cf6' },
  { key: 'pink', value: '#ec4899' },
  { key: 'gray', value: '#64748b' },
];

export type RelationColorKey =
  | 'red'
  | 'gray'
  | 'pink'
  | 'teal'
  | 'blue'
  | 'green'
  | 'orange'
  | 'yellow'
  | 'purple';

const neutralPalettes: Record<'light' | 'dark', Omit<DiagramPalette, keyof AccentTones>> = {
  light: {
    ...labelColors,
    dot: '#d4d4d8',
    node: '#ffffff',
    text: '#18181b',
    muted: '#71717a',
    canvas: '#fafafa',
    border: '#d4d4d8',
    headerText: '#ffffff',
    badges: {
      PK: { fill: '#fef3c7', text: '#b45309' },
      FK: { fill: '#e0f2fe', text: '#0369a1' },
      UQ: { fill: '#ede9fe', text: '#6d28d9' },
      NN: { fill: '#f4f4f5', text: '#52525b' },
    },
  },
  dark: {
    ...labelColors,
    dot: '#3f3f46',
    node: '#18181b',
    text: '#e4e4e7',
    muted: '#a1a1aa',
    canvas: '#0c0c0f',
    border: '#3f3f46',
    headerText: '#ffffff',
    badges: {
      PK: { fill: '#451a03', text: '#fbbf24' },
      FK: { fill: '#082f49', text: '#38bdf8' },
      UQ: { fill: '#2e1065', text: '#c4b5fd' },
      NN: { fill: '#27272a', text: '#a1a1aa' },
    },
  },
};

export function buildDiagramPalette(dark: boolean, customTheme: CustomThemeColors | null, accent: AccentFamily): DiagramPalette {
  const mode = dark ? 'dark' : 'light';
  const base: DiagramPalette = { ...neutralPalettes[mode], ...accentTones[accent][mode] };
  if (!customTheme) return base;
  const shade = customThemeShades(customTheme);

  if (dark) {
    return {
      ...base,
      dot: shade('zinc', 700),
      node: shade('zinc', 900),
      text: shade('zinc', 200),
      edge: shade('cyan', 400),
      muted: shade('zinc', 400),
      canvas: shade('zinc', 950),
      border: shade('zinc', 700),
      accent: shade('cyan', 300),
      header: shade('cyan', 700),
      partitionedHeader: shade('cyan', 800),
      badges: { ...base.badges, NN: { fill: shade('zinc', 800), text: shade('zinc', 400) } },
    };
  }
  return {
    ...base,
    dot: shade('zinc', 300),
    node: shade('zinc', 50),
    text: shade('zinc', 900),
    edge: shade('cyan', 600),
    muted: shade('zinc', 500),
    canvas: shade('zinc', 50),
    border: shade('zinc', 300),
    accent: shade('cyan', 500),
    header: shade('cyan', 600),
    partitionedHeader: shade('cyan', 700),
    badges: { ...base.badges, NN: { fill: shade('zinc', 100), text: shade('zinc', 600) } },
  };
}
