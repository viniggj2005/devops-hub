import type { VulpesSettingsConfig } from '../../../interfaces/GeneralConfigsInterfaces';

export const defaultVulpesListFontSize = 12;

export const vulpesListFontSizeRange = { min: 10, max: 20 };

export const defaultVulpesSettings = (): VulpesSettingsConfig => ({
  focusOpenCollection: false,
  listFontSize: defaultVulpesListFontSize,
});

export interface VulpesListMetrics {
  fontSize: number;
  iconSize: number;
  badgeWidth: number;
  itemHeight: number;
  badgeFontSize: number;
  countFontSize: number;
  emptyFontSize: number;
  collectionHeight: number;
}

export const buildVulpesListMetrics = (fontSize: number): VulpesListMetrics => ({
  fontSize,
  countFontSize: Math.max(9, fontSize - 2),
  emptyFontSize: Math.max(10, fontSize - 1),
  badgeWidth: Math.round(fontSize * 3.7),
  iconSize: Math.max(12, Math.round(fontSize * 1.15)),
  itemHeight: Math.max(24, Math.round(fontSize * 2.35)),
  badgeFontSize: Math.max(8, Math.round(fontSize * 0.75)),
  collectionHeight: Math.max(28, Math.round(fontSize * 2.65)),
});
