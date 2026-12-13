import { create } from 'zustand';
import toast from 'react-hot-toast';
import { Events } from '@wailsio/runtime';
import { getToken } from '../../../contexts/AuthContext';
import { isHexColor } from '../functions/CustomThemePalette';
import { currentDictionary } from '../../i18n/TranslateError';
import { windowInstanceId } from '../../appFrame/WindowContext';
import { errorMessage } from '../../shared/functions/ErrorMessage';
import { readStoredGlobalTheme } from '../functions/StoredGlobalTheme';
import { defaultOctohubColors } from '../constants/OctohubColorDefaults';
import { appModules, defaultCustomTheme } from '../../shared/constants/AppModules';
import { defaultLynxModelerColorsConfig } from '../constants/LynxModelerColorDefaults';
import { defaultTerminalTheme, terminalFontSizeRange } from '../constants/TerminalThemePresets';
import { defaultSqlEditorTheme, sqlEditorFontSizeRange } from '../constants/SqlEditorThemePresets';
import {
  defaultVulpesSettings,
  vulpesListFontSizeRange,
  defaultVulpesListFontSize,
} from '../constants/VulpesSettingsDefaults';
import {
  saveThemeProfileApi,
  saveGeneralConfigApi,
  deleteThemeProfileApi,
  findAllThemeProfilesApi,
  findAllGeneralConfigsApi,
  saveManyGeneralConfigsApi,
} from '../services/GeneralConfigsService';
import {
  ThemeBase,
  ConfigType,
  PanelLayout,
  ThemeProfile,
  ModuleConfig,
  PanelLayouts,
  OctohubColors,
  CustomThemeColors,
  PanelLayoutModule,
  ConfigurableModule,
  ThemeProfileConfig,
  TerminalThemeConfig,
  VulpesSettingsConfig,
  SqlEditorThemeConfig,
  ModuleThemePreference,
  LynxModelerColorsConfig,
  SaveGeneralConfigPayload,
} from '../../../interfaces/GeneralConfigsInterfaces';
import * as generalConfigsDtos from '../../../../bindings/docker-manager-go/src/generalConfigs/dtos/models';

type ModulesConfig = Record<ConfigurableModule, ModuleConfig>;

interface GeneralConfigsState {
  loaded: boolean;
  reset: () => void;
  modules: ModulesConfig;
  load: () => Promise<void>;
  showToolsOnHome: boolean;
  panelLayouts: PanelLayouts;
  octohubColors: OctohubColors;
  themeProfiles: ThemeProfile[];
  terminalTheme: TerminalThemeConfig;
  vulpesSettings: VulpesSettingsConfig;
  sqlEditorTheme: SqlEditorThemeConfig;
  lynxModelerColors: LynxModelerColorsConfig;
  setShowToolsOnHome: (showOnHome: boolean) => Promise<void>;
  restoreDefaultThemes: () => Promise<ThemeBase | null>;
  deleteThemeProfile: (profile: ThemeProfile) => Promise<void>;
  applyThemeProfile: (profile: ThemeProfile) => Promise<boolean>;
  buildThemeSnapshot: (globalTheme: ThemeBase) => ThemeProfileConfig;
  setOctohubColors: (octohubColors: OctohubColors) => Promise<void>;
  setTerminalTheme: (terminalTheme: TerminalThemeConfig) => Promise<void>;
  setVulpesSettings: (vulpesSettings: VulpesSettingsConfig) => Promise<void>;
  setSqlEditorTheme: (sqlEditorTheme: SqlEditorThemeConfig) => Promise<void>;
  setLynxModelerColors: (lynxModelerColors: LynxModelerColorsConfig) => Promise<void>;
  setPanelLayout: (moduleName: PanelLayoutModule, panelLayout: PanelLayout) => Promise<void>;
  renameThemeProfile: (profile: ThemeProfile, name: string) => Promise<boolean>;
  createThemeProfile: (name: string, globalTheme: ThemeBase) => Promise<boolean>;
  setShowOnHome: (moduleName: ConfigurableModule, showOnHome: boolean) => Promise<void>;
  overwriteThemeProfile: (profile: ThemeProfile, globalTheme: ThemeBase) => Promise<void>;
  setModuleTheme: (moduleName: ConfigurableModule, theme: ModuleThemePreference) => Promise<void>;
  setModuleCustomTheme: (moduleName: ConfigurableModule, customTheme: CustomThemeColors) => Promise<void>;
}

const themePreferences: ModuleThemePreference[] = ['light', 'dark', 'custom'];

const panelLayoutModules: PanelLayoutModule[] = ['vulpes', 'talpadb'];

const isPanelLayoutModule = (moduleName: ConfigurableModule): moduleName is PanelLayoutModule =>
  panelLayoutModules.includes(moduleName as PanelLayoutModule);

const defaultPanelLayouts = (): PanelLayouts => ({ vulpes: 'below', talpadb: 'below' });

const parsePanelLayout = (value: unknown): PanelLayout => (value === 'beside' ? 'beside' : 'below');

const parseVulpesListFontSize = (value: unknown): number => {
  const fontSize = Number(value);
  const isValidFontSize =
    Number.isInteger(fontSize) &&
    fontSize >= vulpesListFontSizeRange.min &&
    fontSize <= vulpesListFontSizeRange.max;
  return isValidFontSize ? fontSize : defaultVulpesListFontSize;
};

const parseVulpesSettings = (values: Record<string, unknown>): VulpesSettingsConfig => ({
  focusOpenCollection: values.focusOpenCollection === true,
  listFontSize: parseVulpesListFontSize(values.listFontSize),
});

const userConfig = (
  moduleName: ConfigurableModule,
  showOnHome: boolean,
  panelLayouts: PanelLayouts,
  vulpesSettings: VulpesSettingsConfig,
) => {
  if (moduleName === 'vulpes') {
    return {
      showOnHome,
      panelLayout: panelLayouts.vulpes,
      listFontSize: vulpesSettings.listFontSize,
      focusOpenCollection: vulpesSettings.focusOpenCollection,
    };
  }
  if (isPanelLayoutModule(moduleName)) {
    return { showOnHome, panelLayout: panelLayouts[moduleName] };
  }
  return { showOnHome };
};

export const generalConfigsChangedEvent = 'general-configs:changed';

const notifyConfigsChanged = () => Events.Emit(generalConfigsChangedEvent, windowInstanceId);

const buildDefaultModules = (): ModulesConfig => {
  const defaultTheme = readStoredGlobalTheme();
  return Object.fromEntries(
    appModules.map(module => [
      module.configName,
      { showOnHome: true, theme: defaultTheme, customTheme: defaultCustomTheme(module.configName) },
    ]),
  ) as ModulesConfig;
};

const parseConfig = (rawConfig: string): Record<string, unknown> => {
  try {
    const parsed = JSON.parse(rawConfig);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const isThemePreference = (value: unknown): value is ModuleThemePreference =>
  themePreferences.includes(value as ModuleThemePreference);

const parseCustomTheme = (value: unknown, fallback: CustomThemeColors): CustomThemeColors => {
  if (!value || typeof value !== 'object') return fallback;
  const candidate = value as Partial<CustomThemeColors>;
  return {
    base: candidate.base === 'light' || candidate.base === 'dark' ? candidate.base : fallback.base,
    text: isHexColor(candidate.text) ? candidate.text : fallback.text,
    primary: isHexColor(candidate.primary) ? candidate.primary : fallback.primary,
    background: isHexColor(candidate.background) ? candidate.background : fallback.background,
  };
};

const parseColorRecord = <Colors extends Record<string, string>>(value: unknown, fallback: Colors): Colors => {
  if (!value || typeof value !== 'object') return fallback;
  const candidate = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(fallback).map(([key, fallbackColor]) => [key, isHexColor(candidate[key]) ? candidate[key] : fallbackColor]),
  ) as Colors;
};

const parseFontTheme = <Config extends { preset: string; fontSize: number; colors: Record<string, string> }>(
  values: Record<string, unknown>,
  fallback: Config,
  fontSizeRange: { min: number; max: number },
): Config => {
  const fontSize = Number(values.fontSize);
  const isValidFontSize = Number.isInteger(fontSize) && fontSize >= fontSizeRange.min && fontSize <= fontSizeRange.max;
  return {
    ...fallback,
    preset: typeof values.preset === 'string' ? values.preset : fallback.preset,
    fontSize: isValidFontSize ? fontSize : fallback.fontSize,
    colors: parseColorRecord(values.colors, fallback.colors),
  };
};

const parseTerminalTheme = (values: Record<string, unknown>): TerminalThemeConfig =>
  parseFontTheme(values, defaultTerminalTheme(), terminalFontSizeRange);

const parseSqlEditorTheme = (values: Record<string, unknown>): SqlEditorThemeConfig =>
  parseFontTheme(values, defaultSqlEditorTheme(), sqlEditorFontSizeRange);

const parseLynxModelerColors = (values: Record<string, unknown>): LynxModelerColorsConfig => {
  const fallback = defaultLynxModelerColorsConfig();
  return {
    enabled: values.enabled === true,
    colors: parseColorRecord(values.colors, fallback.colors),
  };
};

const asValues = (value: unknown) => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {});

const themeConfig = (moduleConfig: ModuleConfig) => ({
  mode: moduleConfig.theme,
  custom: moduleConfig.customTheme,
});

const parseThemeProfileConfig = (rawConfig: string): ThemeProfileConfig => {
  const values = parseConfig(rawConfig);
  const defaultModules = buildDefaultModules();
  const savedModules = (values.modules && typeof values.modules === 'object' ? values.modules : {}) as Record<string, Record<string, unknown>>;
  const modules = Object.fromEntries(
    appModules.map(module => {
      const fallback = defaultModules[module.configName];
      const savedModule = savedModules[module.configName] ?? {};
      return [module.configName, {
        theme: isThemePreference(savedModule.theme) ? savedModule.theme : fallback.theme,
        customTheme: parseCustomTheme(savedModule.customTheme, fallback.customTheme),
      }];
    }),
  ) as ThemeProfileConfig['modules'];
  return {
    globalTheme: values.globalTheme === 'dark' || values.globalTheme === 'light' ? values.globalTheme : readStoredGlobalTheme(),
    octohubColors: parseColorRecord(values.octohubColors, { ...defaultOctohubColors }),
    terminalTheme: parseTerminalTheme(asValues(values.terminalTheme)),
    sqlEditorTheme: parseSqlEditorTheme(asValues(values.sqlEditorTheme)),
    lynxModelerColors: parseLynxModelerColors(asValues(values.lynxModelerColors)),
    modules,
  };
};

const toThemeProfile = (profileDto: generalConfigsDtos.ThemeProfileDto): ThemeProfile => ({
  id: profileDto.id,
  name: profileDto.name,
  config: parseThemeProfileConfig(profileDto.config),
});

const sortProfiles = (profiles: ThemeProfile[]) =>
  [...profiles].sort((first, second) => first.name.localeCompare(second.name, undefined, { sensitivity: 'base' }));

const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([first], [second]) => first.localeCompare(second));
    return `{${entries.map(([key, entryValue]) => `${JSON.stringify(key)}:${stableStringify(entryValue)}`).join(',')}}`;
  }
  return JSON.stringify(value);
};

export const isSameThemeConfig = (first: ThemeProfileConfig, second: ThemeProfileConfig) =>
  stableStringify(first) === stableStringify(second);

const configErrors = () => currentDictionary().preferences.configErrors;

const showError = (message: string, error: unknown) => {
  toast.error(`${message}: ${errorMessage(error)}`);
};

export const useGeneralConfigsStore = create<GeneralConfigsState>((set, get) => {
  const updateModule = async (
    moduleName: ConfigurableModule,
    changes: Partial<ModuleConfig>,
    configType: ConfigType,
    buildConfig: (moduleConfig: ModuleConfig) => Record<string, unknown>,
  ) => {
    const previousConfig = get().modules[moduleName];
    const nextConfig = { ...previousConfig, ...changes };
    set(state => ({ modules: { ...state.modules, [moduleName]: nextConfig } }));
    try {
      await saveGeneralConfigApi(getToken() ?? '', { moduleName, configType, config: buildConfig(nextConfig) });
      notifyConfigsChanged();
    } catch (error) {
      set(state => ({ modules: { ...state.modules, [moduleName]: previousConfig } }));
      showError(configErrors().saveConfig, error);
    }
  };

  const saveModuleColors = async <
    Key extends 'terminalTheme' | 'octohubColors' | 'sqlEditorTheme' | 'lynxModelerColors',
  >(
    stateKey: Key,
    moduleName: ConfigurableModule,
    nextValue: GeneralConfigsState[Key],
  ) => {
    const previousValue = get()[stateKey];
    set({ [stateKey]: nextValue } as Pick<GeneralConfigsState, Key>);
    try {
      await saveGeneralConfigApi(getToken() ?? '', { moduleName, configType: 'colors', config: { ...nextValue } });
      notifyConfigsChanged();
    } catch (error) {
      set({ [stateKey]: previousValue } as Pick<GeneralConfigsState, Key>);
      showError(configErrors().saveColors, error);
    }
  };

  const savePanelLayout = async (moduleName: PanelLayoutModule, panelLayout: PanelLayout) => {
    const previousLayouts = get().panelLayouts;
    const panelLayouts = { ...previousLayouts, [moduleName]: panelLayout };
    const { showOnHome } = get().modules[moduleName];
    set({ panelLayouts });
    try {
      const config = userConfig(moduleName, showOnHome, panelLayouts, get().vulpesSettings);
      await saveGeneralConfigApi(getToken() ?? '', { moduleName, configType: 'user', config });
      notifyConfigsChanged();
    } catch (error) {
      set({ panelLayouts: previousLayouts });
      showError(configErrors().saveConfig, error);
    }
  };

  const saveVulpesSettings = async (vulpesSettings: VulpesSettingsConfig) => {
    const previousSettings = get().vulpesSettings;
    const nextSettings: VulpesSettingsConfig = {
      focusOpenCollection: vulpesSettings.focusOpenCollection === true,
      listFontSize: parseVulpesListFontSize(vulpesSettings.listFontSize),
    };
    const { showOnHome } = get().modules.vulpes;
    set({ vulpesSettings: nextSettings });
    try {
      const config = userConfig('vulpes', showOnHome, get().panelLayouts, nextSettings);
      await saveGeneralConfigApi(getToken() ?? '', { moduleName: 'vulpes', configType: 'user', config });
      notifyConfigsChanged();
    } catch (error) {
      set({ vulpesSettings: previousSettings });
      showError(configErrors().saveConfig, error);
    }
  };

  const saveProfile = async (profile: { id: number; name: string; config: ThemeProfileConfig }) => {
    const savedProfile = toThemeProfile(await saveThemeProfileApi(getToken() ?? '', profile));
    set(state => ({
      themeProfiles: sortProfiles([...state.themeProfiles.filter(item => item.id !== savedProfile.id), savedProfile]),
    }));
    notifyConfigsChanged();
  };

  const buildThemeSnapshot = (globalTheme: ThemeBase): ThemeProfileConfig => {
    const { modules, octohubColors, terminalTheme, sqlEditorTheme, lynxModelerColors } = get();
    return {
      globalTheme,
      octohubColors: { ...octohubColors },
      lynxModelerColors: { ...lynxModelerColors, colors: { ...lynxModelerColors.colors } },
      terminalTheme: { ...terminalTheme, colors: { ...terminalTheme.colors } },
      sqlEditorTheme: { ...sqlEditorTheme, colors: { ...sqlEditorTheme.colors } },
      modules: Object.fromEntries(
        appModules.map(module => [module.configName, {
          theme: modules[module.configName].theme,
          customTheme: { ...modules[module.configName].customTheme },
        }]),
      ) as ThemeProfileConfig['modules'],
    };
  };

  return {
    loaded: false,
    themeProfiles: [],
    showToolsOnHome: true,
    modules: buildDefaultModules(),
    panelLayouts: defaultPanelLayouts(),
    terminalTheme: defaultTerminalTheme(),
    sqlEditorTheme: defaultSqlEditorTheme(),
    vulpesSettings: defaultVulpesSettings(),
    octohubColors: { ...defaultOctohubColors },
    lynxModelerColors: defaultLynxModelerColorsConfig(),

    buildThemeSnapshot,

    reset: () => set({
      loaded: false,
      themeProfiles: [],
      showToolsOnHome: true,
      modules: buildDefaultModules(),
      panelLayouts: defaultPanelLayouts(),
      terminalTheme: defaultTerminalTheme(),
      sqlEditorTheme: defaultSqlEditorTheme(),
      vulpesSettings: defaultVulpesSettings(),
      octohubColors: { ...defaultOctohubColors },
      lynxModelerColors: defaultLynxModelerColorsConfig(),
    }),

    load: async () => {
      const token = getToken();
      if (!token) return;
      try {
        const [savedConfigs, savedProfiles] = await Promise.all([
          findAllGeneralConfigsApi(token),
          findAllThemeProfilesApi(token),
        ]);
        const themeProfiles = sortProfiles((savedProfiles ?? []).map(toThemeProfile));
        const modules = buildDefaultModules();
        let showToolsOnHome = true;
        let terminalTheme = defaultTerminalTheme();
        let sqlEditorTheme = defaultSqlEditorTheme();
        let vulpesSettings = defaultVulpesSettings();
        let octohubColors = { ...defaultOctohubColors };
        let lynxModelerColors = defaultLynxModelerColorsConfig();
        const panelLayouts = defaultPanelLayouts();
        for (const savedConfig of savedConfigs) {
          if (savedConfig.moduleName === 'tools') {
            const values = parseConfig(savedConfig.config);
            if (savedConfig.configType === 'user' && typeof values.showOnHome === 'boolean') {
              showToolsOnHome = values.showOnHome;
            }
            continue;
          }
          const moduleName = savedConfig.moduleName as ConfigurableModule;
          if (!(moduleName in modules)) continue;
          const values = parseConfig(savedConfig.config);
          if (savedConfig.configType === 'user' && typeof values.showOnHome === 'boolean') {
            modules[moduleName].showOnHome = values.showOnHome;
          }
          if (savedConfig.configType === 'user' && isPanelLayoutModule(moduleName)) {
            panelLayouts[moduleName] = parsePanelLayout(values.panelLayout ?? values.responseLayout);
          }
          if (savedConfig.configType === 'user' && moduleName === 'vulpes') {
            vulpesSettings = parseVulpesSettings(values);
          }
          if (savedConfig.configType === 'theme') {
            if (isThemePreference(values.mode)) modules[moduleName].theme = values.mode;
            modules[moduleName].customTheme = parseCustomTheme(values.custom, modules[moduleName].customTheme);
          }
          if (savedConfig.configType === 'colors' && moduleName === 'ferretshell') {
            terminalTheme = parseTerminalTheme(values);
          }
          if (savedConfig.configType === 'colors' && moduleName === 'talpadb') {
            sqlEditorTheme = parseSqlEditorTheme(values);
          }
          if (savedConfig.configType === 'colors' && moduleName === 'octohub') {
            octohubColors = parseColorRecord(values, octohubColors);
          }
          if (savedConfig.configType === 'colors' && moduleName === 'lynxmodeler') {
            lynxModelerColors = parseLynxModelerColors(values);
          }
        }
        set({
          modules,
          panelLayouts,
          terminalTheme,
          themeProfiles,
          octohubColors,
          sqlEditorTheme,
          vulpesSettings,
          showToolsOnHome,
          lynxModelerColors,
          loaded: true,
        });
      } catch (error) {
        set({ loaded: true });
        showError(configErrors().loadConfigs, error);
      }
    },

    setShowOnHome: (moduleName, showOnHome) =>
      updateModule(moduleName, { showOnHome }, 'user', moduleConfig =>
        userConfig(moduleName, moduleConfig.showOnHome, get().panelLayouts, get().vulpesSettings)),

    setShowToolsOnHome: async showOnHome => {
      const previousValue = get().showToolsOnHome;
      set({ showToolsOnHome: showOnHome });
      try {
        await saveGeneralConfigApi(getToken() ?? '', {
          moduleName: 'tools',
          configType: 'user',
          config: { showOnHome },
        });
        notifyConfigsChanged();
      } catch (error) {
        set({ showToolsOnHome: previousValue });
        showError(configErrors().saveConfig, error);
      }
    },

    setModuleTheme: (moduleName, theme) =>
      updateModule(moduleName, { theme }, 'theme', themeConfig),

    setModuleCustomTheme: (moduleName, customTheme) =>
      updateModule(moduleName, { customTheme }, 'theme', themeConfig),

    setOctohubColors: octohubColors => saveModuleColors('octohubColors', 'octohub', octohubColors),

    setTerminalTheme: terminalTheme => saveModuleColors('terminalTheme', 'ferretshell', terminalTheme),

    setSqlEditorTheme: sqlEditorTheme => saveModuleColors('sqlEditorTheme', 'talpadb', sqlEditorTheme),

    setLynxModelerColors: lynxModelerColors =>
      saveModuleColors('lynxModelerColors', 'lynxmodeler', lynxModelerColors),

    setPanelLayout: savePanelLayout,

    setVulpesSettings: saveVulpesSettings,

    createThemeProfile: async (name, globalTheme) => {
      try {
        await saveProfile({ id: 0, name, config: buildThemeSnapshot(globalTheme) });
        return true;
      } catch (error) {
        showError(configErrors().saveProfile, error);
        return false;
      }
    },

    renameThemeProfile: async (profile, name) => {
      try {
        await saveProfile({ ...profile, name });
        return true;
      } catch (error) {
        showError(configErrors().renameProfile, error);
        return false;
      }
    },

    overwriteThemeProfile: async (profile, globalTheme) => {
      try {
        await saveProfile({ ...profile, config: buildThemeSnapshot(globalTheme) });
      } catch (error) {
        showError(configErrors().updateProfile, error);
      }
    },

    deleteThemeProfile: async profile => {
      try {
        await deleteThemeProfileApi(getToken() ?? '', profile.id);
        set(state => ({ themeProfiles: state.themeProfiles.filter(item => item.id !== profile.id) }));
        notifyConfigsChanged();
      } catch (error) {
        showError(configErrors().deleteProfile, error);
      }
    },

    applyThemeProfile: profile => applyThemeConfig(profile.config, configErrors().applyProfile),

    restoreDefaultThemes: async () => {
      const defaultConfig = buildDefaultThemeConfig();
      const restored = await applyThemeConfig(defaultConfig, configErrors().restoreThemes);
      return restored ? defaultConfig.globalTheme : null;
    },
  };
});

function buildDefaultThemeConfig(): ThemeProfileConfig {
  const globalTheme: ThemeBase = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return {
    globalTheme,
    terminalTheme: defaultTerminalTheme(),
    sqlEditorTheme: defaultSqlEditorTheme(),
    octohubColors: { ...defaultOctohubColors },
    lynxModelerColors: defaultLynxModelerColorsConfig(),
    modules: Object.fromEntries(
      appModules.map(module => [module.configName, { theme: globalTheme, customTheme: defaultCustomTheme(module.configName) }]),
    ) as ThemeProfileConfig['modules'],
  };
}

async function applyThemeConfig(config: ThemeProfileConfig, errorMessageText: string): Promise<boolean> {
  const { getState, setState } = useGeneralConfigsStore;
  const {
    modules: previousModules,
    octohubColors: previousOctohubColors,
    terminalTheme: previousTerminalTheme,
    sqlEditorTheme: previousSqlEditorTheme,
    lynxModelerColors: previousLynxModelerColors,
  } = getState();
  const modules = Object.fromEntries(
    appModules.map(module => [module.configName, {
      ...previousModules[module.configName],
      theme: config.modules[module.configName].theme,
      customTheme: config.modules[module.configName].customTheme,
    }]),
  ) as ModulesConfig;
  const payloads: SaveGeneralConfigPayload[] = [
    ...appModules.map(module => ({
      configType: 'theme' as const,
      moduleName: module.configName,
      config: themeConfig(modules[module.configName]),
    })),
    { moduleName: 'octohub', configType: 'colors', config: { ...config.octohubColors } },
    { moduleName: 'ferretshell', configType: 'colors', config: { ...config.terminalTheme } },
    { moduleName: 'talpadb', configType: 'colors', config: { ...config.sqlEditorTheme } },
    { moduleName: 'lynxmodeler', configType: 'colors', config: { ...config.lynxModelerColors } },
  ];
  setState({
    modules,
    octohubColors: config.octohubColors,
    terminalTheme: config.terminalTheme,
    sqlEditorTheme: config.sqlEditorTheme,
    lynxModelerColors: config.lynxModelerColors,
  });
  try {
    await saveManyGeneralConfigsApi(getToken() ?? '', payloads);
    notifyConfigsChanged();
    return true;
  } catch (error) {
    setState({
      modules: previousModules,
      octohubColors: previousOctohubColors,
      terminalTheme: previousTerminalTheme,
      sqlEditorTheme: previousSqlEditorTheme,
      lynxModelerColors: previousLynxModelerColors,
    });
    showError(errorMessageText, error);
    return false;
  }
}
