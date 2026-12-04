import ColorField from './ColorField';
import { RotateCcw } from 'lucide-react';
import React, { useCallback, useMemo } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { useDebouncedDraft } from '../hooks/useDebouncedDraft';
import { useGeneralConfigsStore } from '../store/GeneralConfigsStore';
import { moduleByConfigName } from '../../shared/constants/AppModules';
import { buildDiagramPalette, type DiagramPalette } from '../../shared/diagram/constants/DiagramPalette';
import { LynxModelerColors } from '../../../interfaces/GeneralConfigsInterfaces';
import {
  lynxModelerColorGroups,
  defaultLynxModelerColorsConfig,
} from '../constants/LynxModelerColorDefaults';

const PREVIEW_TABLES = [
  { x: 16, title: 'customer', rows: ['id', 'name', 'email'] },
  { x: 236, title: 'orders', rows: ['id', 'customer_id', 'total'] },
];

interface LynxModelerColorsPreviewProps {
  colors: LynxModelerColors;
  lines: Pick<DiagramPalette, 'edge' | 'accent'>;
}

const LynxModelerColorsPreview: React.FC<LynxModelerColorsPreviewProps> = ({ colors, lines }) => (
  <svg viewBox="0 0 400 150" className="w-full rounded-xl border border-gray-200 dark:border-white/10">
    <defs>
      <pattern id="lynx-preview-dots" width="16" height="16" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r="1" fill={colors.dot} />
      </pattern>
    </defs>
    <rect width="400" height="150" fill={colors.canvas} />
    <rect width="400" height="150" fill="url(#lynx-preview-dots)" />
    <path d="M 164 62 C 200 62, 200 92, 236 92" fill="none" stroke={lines.edge} strokeWidth="1.6" />
    <path d="M 164 106 C 200 106, 200 118, 236 118" fill="none" stroke={lines.accent} strokeWidth="2.4" />
    <rect x="166" y="66" width="68" height="16" rx="3" fill={colors.labelFill} stroke={colors.labelBorder} />
    <text x="200" y="77" textAnchor="middle" fontSize="8" fill={colors.labelText}>
      customer_fk
    </text>
    {PREVIEW_TABLES.map((table) => (
      <g key={table.title}>
        <rect x={table.x} y="30" width="148" height="96" rx="6" fill={colors.node} stroke={colors.border} />
        <path
          d={`M ${table.x} 36 a 6 6 0 0 1 6 -6 h 136 a 6 6 0 0 1 6 6 v 16 h -148 z`}
          fill={colors.header}
        />
        <text x={table.x + 10} y="45" fontSize="10" fontWeight="600" fill={colors.headerText}>
          {table.title}
        </text>
        {table.rows.map((row, rowPosition) => (
          <text key={row} x={table.x + 10} y={68 + rowPosition * 18} fontSize="9" fontFamily="monospace" fill={colors.text}>
            {row}
          </text>
        ))}
      </g>
    ))}
  </svg>
);

const LynxModelerColorsSettings: React.FC = () => {
  const { dictionary } = useTranslation();
  const { common } = dictionary.preferences;
  const colorsTexts = dictionary.preferences.lynxModelerColors;
  const savedConfig = useGeneralConfigsStore((state) => state.lynxModelerColors);
  const moduleConfig = useGeneralConfigsStore((state) => state.modules.lynxmodeler);
  const setLynxModelerColors = useGeneralConfigsStore((state) => state.setLynxModelerColors);
  const saveConfig = useCallback(setLynxModelerColors, [setLynxModelerColors]);
  const [draftConfig, setDraftConfig] = useDebouncedDraft(savedConfig, saveConfig);

  const palette = useMemo(() => {
    const customTheme = moduleConfig.theme === 'custom' ? moduleConfig.customTheme : null;
    const isDark = moduleConfig.theme === 'dark' || customTheme?.base === 'dark';
    return buildDiagramPalette(isDark, customTheme, moduleByConfigName.lynxmodeler.accentFamily);
  }, [moduleConfig]);

  const themeColors = useMemo(
    () =>
      Object.fromEntries(
        Object.keys(defaultLynxModelerColorsConfig().colors).map((key) => [key, palette[key as keyof LynxModelerColors]]),
      ) as LynxModelerColors,
    [palette],
  );

  const shownColors = draftConfig.enabled ? draftConfig.colors : themeColors;

  const toggleCustomColors = () =>
    setDraftConfig((current) =>
      current.enabled ? { ...current, enabled: false } : { enabled: true, colors: { ...themeColors } },
    );

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">{colorsTexts.title}</h2>
          <p className="text-gray-500 dark:text-zinc-400 mt-1">{colorsTexts.description}</p>
        </div>
        <button
          type="button"
          onClick={() => setDraftConfig(defaultLynxModelerColorsConfig())}
          className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-gray-500 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-white/5"
        >
          <RotateCcw className="w-4 h-4" />
          {common.restoreDefault}
        </button>
      </header>

      <label className="flex items-start gap-3 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 cursor-pointer">
        <input
          type="checkbox"
          checked={draftConfig.enabled}
          onChange={toggleCustomColors}
          className="mt-0.5 h-4 w-4 accent-blue-600"
        />
        <span>
          <span className="block text-sm font-semibold">{colorsTexts.enable}</span>
          <span className="block text-xs text-gray-500 dark:text-zinc-400">{colorsTexts.enableHint}</span>
        </span>
      </label>

      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <div className={`space-y-6 ${draftConfig.enabled ? '' : 'pointer-events-none opacity-50'}`}>
          {lynxModelerColorGroups.map((group) => (
            <div key={group.id}>
              <h3 className="text-sm font-semibold">{colorsTexts.groups[group.id].title}</h3>
              <p className="text-xs text-gray-500 dark:text-zinc-400 mb-3">
                {colorsTexts.groups[group.id].description}
              </p>
              <div className="grid gap-3 grid-cols-2">
                {group.keys.map((key) => (
                  <ColorField
                    key={key}
                    hint={colorsTexts.colors[key].hint}
                    label={colorsTexts.colors[key].label}
                    value={shownColors[key]}
                    onChange={(color) =>
                      setDraftConfig((current) => ({ ...current, colors: { ...current.colors, [key]: color } }))
                    }
                  />
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="xl:sticky xl:top-4 self-start space-y-3">
          <h3 className="text-sm font-semibold">{common.preview}</h3>
          <LynxModelerColorsPreview colors={shownColors} lines={palette} />
          <p className="text-xs text-gray-500 dark:text-zinc-400">{colorsTexts.relationHint}</p>
        </div>
      </div>
    </section>
  );
};

export default LynxModelerColorsSettings;
