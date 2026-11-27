import { useGeneralConfigsStore } from '../../settings/store/GeneralConfigsStore';
import type { ResponseLayout } from '../../../interfaces/VulpesInterfaces';

export const useResponseLayout = (): ResponseLayout =>
  useGeneralConfigsStore((state) => state.vulpesPreferences.responseLayout);
