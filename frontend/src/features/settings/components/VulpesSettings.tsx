import React, { useCallback, useMemo } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { useDebouncedDraft } from '../hooks/useDebouncedDraft';
import { useGeneralConfigsStore } from '../store/GeneralConfigsStore';
import { ChevronRight, FolderOpen, Library, RotateCcw } from 'lucide-react';
import {
  defaultVulpesSettings,
  buildVulpesListMetrics,
  vulpesListFontSizeRange,
} from '../constants/VulpesSettingsDefaults';

interface PreviewRequest {
  name: string;
  badge: string;
  active?: boolean;
  badgeClass: string;
}

const VulpesSettings: React.FC = () => {
  const { dictionary } = useTranslation();
  const { common } = dictionary.preferences;
  const vulpesTexts = dictionary.preferences.vulpes;
  const savedSettings = useGeneralConfigsStore((state) => state.vulpesSettings);
  const setVulpesSettings = useGeneralConfigsStore((state) => state.setVulpesSettings);
  const saveSettings = useCallback(setVulpesSettings, [setVulpesSettings]);
  const [draftSettings, setDraftSettings] = useDebouncedDraft(savedSettings, saveSettings);

  const listMetrics = useMemo(
    () => buildVulpesListMetrics(draftSettings.listFontSize),
    [draftSettings.listFontSize],
  );

  const previewRequests: PreviewRequest[] = [
    {
      active: true,
      badge: 'GET',
      name: vulpesTexts.sampleGet,
      badgeClass: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      badge: 'POST',
      name: vulpesTexts.samplePost,
      badgeClass: 'text-amber-600 dark:text-amber-400',
    },
    {
      badge: 'DELETE',
      name: vulpesTexts.sampleDelete,
      badgeClass: 'text-rose-600 dark:text-rose-400',
    },
    {
      badge: 'WS',
      name: vulpesTexts.sampleWs,
      badgeClass: 'text-sky-600 dark:text-sky-400',
    },
  ];

  const iconStyle = { width: listMetrics.iconSize, height: listMetrics.iconSize };

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">{vulpesTexts.title}</h2>
          <p className="text-gray-500 dark:text-zinc-400 mt-1">{vulpesTexts.description}</p>
        </div>
        <button
          type="button"
          onClick={() => setDraftSettings(defaultVulpesSettings())}
          className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-gray-500 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-white/5"
        >
          <RotateCcw className="w-4 h-4" />
          {common.restoreDefault}
        </button>
      </header>

      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-5 space-y-3">
            <label className="block">
              <span className="flex items-center justify-between text-sm font-semibold">
                {vulpesTexts.listFontSize}
                <span className="font-mono text-gray-500 dark:text-zinc-400">{draftSettings.listFontSize}px</span>
              </span>
              <input
                type="range"
                value={draftSettings.listFontSize}
                min={vulpesListFontSizeRange.min}
                max={vulpesListFontSizeRange.max}
                onChange={(event) =>
                  setDraftSettings((current) => ({ ...current, listFontSize: Number(event.target.value) }))
                }
                className="mt-3 w-full accent-amber-500"
              />
            </label>
            <div className="flex items-center justify-between font-mono text-[11px] text-gray-400 dark:text-zinc-500">
              <span>{vulpesListFontSizeRange.min}px</span>
              <span>{vulpesListFontSizeRange.max}px</span>
            </div>
            <p className="text-xs text-gray-500 dark:text-zinc-400">{vulpesTexts.listFontSizeHint}</p>
          </div>

          <label className="flex items-start gap-3 rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-5 cursor-pointer">
            <input
              type="checkbox"
              checked={draftSettings.focusOpenCollection}
              onChange={(event) =>
                setDraftSettings((current) => ({ ...current, focusOpenCollection: event.target.checked }))
              }
              className="mt-0.5 h-4 w-4 accent-amber-500"
            />
            <span>
              <span className="block text-sm font-semibold">{vulpesTexts.focusOpenCollection}</span>
              <span className="block text-xs text-gray-500 dark:text-zinc-400 mt-1">
                {vulpesTexts.focusOpenCollectionHint}
              </span>
            </span>
          </label>
        </div>

        <div className="xl:sticky xl:top-4 self-start space-y-3">
          <h3 className="text-sm font-semibold">{common.preview}</h3>
          <div
            aria-hidden="true"
            className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900 p-2 shadow-sm select-none"
          >
            <div
              style={{ height: listMetrics.collectionHeight, fontSize: listMetrics.fontSize }}
              className="flex items-center gap-1.5 pl-1.5 pr-2 rounded-md font-semibold text-gray-800 dark:text-zinc-100"
            >
              <ChevronRight style={iconStyle} className="flex-shrink-0 text-gray-400 rotate-90" />
              <Library style={iconStyle} className="flex-shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="flex-1 min-w-0 truncate">{vulpesTexts.sampleCollection}</span>
              <span
                style={{ fontSize: listMetrics.countFontSize }}
                className="font-normal text-gray-400 dark:text-zinc-500"
              >
                {previewRequests.length}
              </span>
            </div>

            <div
              style={{ paddingLeft: 20, height: listMetrics.itemHeight, fontSize: listMetrics.fontSize }}
              className="flex items-center gap-1.5 pr-2 rounded-md text-gray-700 dark:text-zinc-300"
            >
              <ChevronRight style={iconStyle} className="flex-shrink-0 text-gray-400 rotate-90" />
              <FolderOpen style={iconStyle} className="flex-shrink-0 text-amber-500" />
              <span className="flex-1 min-w-0 truncate">{vulpesTexts.sampleFolder}</span>
            </div>

            {previewRequests.map((request) => (
              <div
                key={request.badge}
                style={{ paddingLeft: 34, height: listMetrics.itemHeight, fontSize: listMetrics.fontSize }}
                className={`flex items-center gap-1.5 pr-2 rounded-md ${
                  request.active
                    ? 'bg-amber-500/10 text-amber-800 dark:text-amber-200'
                    : 'text-gray-700 dark:text-zinc-300'
                }`}
              >
                <span
                  style={{ width: listMetrics.badgeWidth, fontSize: listMetrics.badgeFontSize }}
                  className={`flex-shrink-0 text-right font-extrabold tracking-wide ${request.badgeClass}`}
                >
                  {request.badge}
                </span>
                <span className="flex-1 min-w-0 truncate">{request.name}</span>
              </div>
            ))}

            {!draftSettings.focusOpenCollection && (
              <div
                style={{ height: listMetrics.collectionHeight, fontSize: listMetrics.fontSize }}
                className="mt-1 flex items-center gap-1.5 pl-1.5 pr-2 rounded-md font-semibold text-gray-800 dark:text-zinc-100"
              >
                <ChevronRight style={iconStyle} className="flex-shrink-0 text-gray-400" />
                <Library style={iconStyle} className="flex-shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="flex-1 min-w-0 truncate">{vulpesTexts.sampleSecondaryCollection}</span>
                <span
                  style={{ fontSize: listMetrics.countFontSize }}
                  className="font-normal text-gray-400 dark:text-zinc-500"
                >
                  3
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

export default VulpesSettings;
