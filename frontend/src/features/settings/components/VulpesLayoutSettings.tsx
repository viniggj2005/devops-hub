import React from 'react';
import { Columns2, Rows2 } from 'lucide-react';
import { useTranslation } from '../../i18n/useTranslation';
import ThemeOptionPicker, { ThemeOption } from './ThemeOptionPicker';
import { useGeneralConfigsStore } from '../store/GeneralConfigsStore';
import type { ResponseLayout } from '../../../interfaces/VulpesInterfaces';

const VulpesLayoutSettings: React.FC = () => {
  const { dictionary } = useTranslation();
  const layoutTexts = dictionary.preferences.vulpesLayout;
  const vulpesPreferences = useGeneralConfigsStore(state => state.vulpesPreferences);
  const setVulpesPreferences = useGeneralConfigsStore(state => state.setVulpesPreferences);

  const layoutOptions: ThemeOption<ResponseLayout>[] = [
    { value: 'below', label: layoutTexts.below, icon: Rows2 },
    { value: 'beside', label: layoutTexts.beside, icon: Columns2 },
  ];

  return (
    <section className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold">{layoutTexts.title}</h2>
        <p className="text-gray-500 dark:text-zinc-400 mt-1">{layoutTexts.description}</p>
      </header>

      <div className="rounded-2xl bg-white dark:bg-zinc-900/50 border border-gray-200 dark:border-white/5 p-5">
        <div className="flex flex-col xl:flex-row xl:items-center gap-4">
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold">{layoutTexts.responsePosition}</h3>
            <p className="text-sm text-gray-500 dark:text-zinc-400">{layoutTexts.responsePositionHint}</p>
          </div>
          <ThemeOptionPicker
            options={layoutOptions}
            label={layoutTexts.responsePosition}
            selected={vulpesPreferences.responseLayout}
            onSelect={responseLayout => setVulpesPreferences({ ...vulpesPreferences, responseLayout })}
          />
        </div>
      </div>
    </section>
  );
};

export default VulpesLayoutSettings;
