import React from 'react';
import { Columns2, Rows2 } from 'lucide-react';
import SettingsModuleRow from './SettingsModuleRow';
import { useTranslation } from '../../i18n/useTranslation';
import { appModules } from '../../shared/constants/AppModules';
import ThemeOptionPicker, { ThemeOption } from './ThemeOptionPicker';
import { useGeneralConfigsStore } from '../store/GeneralConfigsStore';
import type { PanelLayout, PanelLayoutModule } from '../../../interfaces/GeneralConfigsInterfaces';

const PanelLayoutSettings: React.FC = () => {
  const { dictionary } = useTranslation();
  const layoutTexts = dictionary.preferences.panelLayout;
  const panelLayouts = useGeneralConfigsStore(state => state.panelLayouts);
  const setPanelLayout = useGeneralConfigsStore(state => state.setPanelLayout);

  const layoutOptions: ThemeOption<PanelLayout>[] = [
    { value: 'below', label: layoutTexts.below, icon: Rows2 },
    { value: 'beside', label: layoutTexts.beside, icon: Columns2 },
  ];
  const layoutDescriptions: Record<PanelLayoutModule, string> = {
    vulpes: layoutTexts.vulpesPosition,
    talpadb: layoutTexts.talpadbPosition,
  };
  const layoutModules = appModules.filter(
    (module): module is typeof module & { configName: PanelLayoutModule } => module.configName in layoutDescriptions
  );

  return (
    <section className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold">{layoutTexts.title}</h2>
        <p className="text-gray-500 dark:text-zinc-400 mt-1">{layoutTexts.description}</p>
      </header>

      <div className="space-y-3">
        {layoutModules.map(module => (
          <SettingsModuleRow
            key={module.id}
            icon={module.icon}
            title={module.title}
            color={module.color}
            moduleName={module.configName}
            description={layoutDescriptions[module.configName]}
          >
            <ThemeOptionPicker
              options={layoutOptions}
              label={layoutDescriptions[module.configName]}
              selected={panelLayouts[module.configName]}
              onSelect={panelLayout => setPanelLayout(module.configName, panelLayout)}
            />
          </SettingsModuleRow>
        ))}
      </div>
    </section>
  );
};

export default PanelLayoutSettings;
