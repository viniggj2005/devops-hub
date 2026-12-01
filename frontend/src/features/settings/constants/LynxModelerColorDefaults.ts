import {
  LynxModelerColors,
  LynxModelerColorKey,
  LynxModelerColorsConfig,
} from '../../../interfaces/GeneralConfigsInterfaces';

export const defaultLynxModelerColors: LynxModelerColors = {
  dot: '#d4d4d8',
  edge: '#4f46e5',
  node: '#ffffff',
  text: '#18181b',
  accent: '#6366f1',
  border: '#d4d4d8',
  canvas: '#fafafa',
  header: '#4f46e5',
  labelFill: '#fef9c3',
  labelText: '#422006',
  headerText: '#ffffff',
  labelBorder: '#eab308',
};

export const defaultLynxModelerColorsConfig = (): LynxModelerColorsConfig => ({
  enabled: false,
  colors: { ...defaultLynxModelerColors },
});

export const lynxModelerColorGroups: {
  id: 'lines' | 'tables' | 'canvas' | 'labels';
  keys: LynxModelerColorKey[];
}[] = [
  { id: 'lines', keys: ['edge', 'accent'] },
  { id: 'tables', keys: ['header', 'headerText', 'node', 'text', 'border'] },
  { id: 'canvas', keys: ['canvas', 'dot'] },
  { id: 'labels', keys: ['labelFill', 'labelText', 'labelBorder'] },
];
