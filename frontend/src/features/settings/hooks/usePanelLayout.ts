import { useGeneralConfigsStore } from '../store/GeneralConfigsStore';
import type { PanelLayout, PanelLayoutModule } from '../../../interfaces/GeneralConfigsInterfaces';

export const usePanelLayout = (moduleName: PanelLayoutModule): PanelLayout =>
  useGeneralConfigsStore(state => state.panelLayouts[moduleName]);
