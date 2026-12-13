export type ThemeBase = 'light' | 'dark';

export type ConfigType = 'user' | 'theme' | 'colors';

export type ModuleThemePreference = 'light' | 'dark' | 'custom';

export type AccentFamily = 'blue' | 'cyan' | 'amber' | 'indigo' | 'purple' | 'emerald';

export type ConfigurableModule = 'vulpes' | 'octohub' | 'talpadb' | 'ferretshell' | 'lynxmodeler' | 'docker-manager';

export interface CustomThemeColors {
  text: string;
  base: ThemeBase;
  primary: string;
  background: string;
}

export interface ModuleConfig {
  showOnHome: boolean;
  theme: ModuleThemePreference;
  customTheme: CustomThemeColors;
}

export type PanelLayout = 'below' | 'beside';

export type PanelLayoutModule = 'vulpes' | 'talpadb';

export type PanelLayouts = Record<PanelLayoutModule, PanelLayout>;

export interface VulpesSettingsConfig {
  listFontSize: number;
  focusOpenCollection: boolean;
}

export type GeneralConfigModule = ConfigurableModule | 'tools';

export interface SaveGeneralConfigPayload {
  configType: ConfigType;
  moduleName: GeneralConfigModule;
  config: Record<string, unknown>;
}

export type TerminalColorKey =
  | 'red'
  | 'blue'
  | 'cyan'
  | 'black'
  | 'green'
  | 'white'
  | 'yellow'
  | 'cursor'
  | 'magenta'
  | 'brightRed'
  | 'background'
  | 'foreground'
  | 'brightBlue'
  | 'brightCyan'
  | 'brightBlack'
  | 'brightGreen'
  | 'brightWhite'
  | 'brightYellow'
  | 'brightMagenta'
  | 'selectionBackground';

export type TerminalThemeColors = Record<TerminalColorKey, string>;

export interface TerminalThemeConfig {
  preset: string;
  fontSize: number;
  colors: TerminalThemeColors;
}

export type OctohubColorKey =
  | 'added'
  | 'deleted'
  | 'renamed'
  | 'addition'
  | 'deletion'
  | 'modified'
  | 'untracked'
  | 'conflicted';

export type OctohubColors = Record<OctohubColorKey, string>;

export type SqlEditorColorKey =
  | 'type'
  | 'cursor'
  | 'string'
  | 'number'
  | 'keyword'
  | 'comment'
  | 'operator'
  | 'function'
  | 'selection'
  | 'background'
  | 'foreground'
  | 'identifier'
  | 'activeLine'
  | 'lineNumbers';

export type SqlEditorColors = Record<SqlEditorColorKey, string>;

export interface SqlEditorThemeConfig {
  preset: string;
  fontSize: number;
  colors: SqlEditorColors;
}

export type LynxModelerColorKey =
  | 'dot'
  | 'node'
  | 'text'
  | 'border'
  | 'canvas'
  | 'header'
  | 'labelFill'
  | 'labelText'
  | 'headerText'
  | 'labelBorder';

export type LynxModelerColors = Record<LynxModelerColorKey, string>;

export interface LynxModelerColorsConfig {
  enabled: boolean;
  colors: LynxModelerColors;
}

export interface ThemeProfileModuleTheme {
  theme: ModuleThemePreference;
  customTheme: CustomThemeColors;
}

export interface ThemeProfileConfig {
  globalTheme: ThemeBase;
  octohubColors: OctohubColors;
  terminalTheme: TerminalThemeConfig;
  sqlEditorTheme: SqlEditorThemeConfig;
  lynxModelerColors: LynxModelerColorsConfig;
  modules: Record<ConfigurableModule, ThemeProfileModuleTheme>;
}

export interface ThemeProfile {
  id: number;
  name: string;
  config: ThemeProfileConfig;
}
