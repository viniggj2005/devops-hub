import type { ContextMenuItem } from '../../components/menus/AccentContextMenu';
import { relationColorOptions, type RelationColorKey } from '../constants/DiagramPalette';

interface ColorMenuTexts {
  custom: string;
  colors: Record<RelationColorKey, string>;
}

interface ColorMenuOptions {
  resetLabel: string;
  initialColor: string;
  texts: ColorMenuTexts;
  selected?: string | null;
  onChange: (color: string | null) => void;
}

export const pickColor = (initialColor: string, onPick: (color: string) => void) => {
  const picker = document.createElement('input');
  picker.type = 'color';
  picker.value = initialColor;
  picker.addEventListener('change', () => onPick(picker.value.toLowerCase()), { once: true });
  picker.click();
};

export const colorMenuItems = ({
  texts,
  selected,
  onChange,
  resetLabel,
  initialColor,
}: ColorMenuOptions): ContextMenuItem[] => [
  { label: resetLabel, disabled: !selected, onClick: () => onChange(null) },
  { separator: true },
  ...relationColorOptions.map((option) => ({
    label: texts.colors[option.key],
    disabled: selected === option.value,
    onClick: () => onChange(option.value),
  })),
  { separator: true },
  { label: texts.custom, onClick: () => pickColor(selected || initialColor, onChange) },
];
