import { createPortal } from 'react-dom';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { accentClasses } from '../../constants/AccentClasses';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AccentFamily } from '../../../../interfaces/GeneralConfigsInterfaces';

export interface ContextMenuItem {
  label?: string;
  icon?: LucideIcon;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
  items?: ContextMenuItem[];
}

interface MenuEntriesProps {
  accent: AccentFamily;
  items: ContextMenuItem[];
  onClose: () => void;
}

const SUBMENU_WIDTH = 220;

const panelClass =
  'min-w-[220px] max-w-[320px] py-1.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl shadow-2xl text-sm';

const MenuEntries: React.FC<MenuEntriesProps> = ({ items, accent, onClose }) => {
  const [openSubmenu, setOpenSubmenu] = useState<number | null>(null);
  const [submenuSide, setSubmenuSide] = useState<'left' | 'right'>('right');

  const revealSubmenu = (event: React.SyntheticEvent<HTMLElement>, position: number) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    setSubmenuSide(bounds.right + SUBMENU_WIDTH > window.innerWidth - 8 ? 'left' : 'right');
    setOpenSubmenu(position);
  };

  return (
    <>
      {items.map((item, position) => {
        if (item.separator)
          return (
            <div key={`separator-${position}`} className="my-1 h-px bg-gray-100 dark:bg-white/5" />
          );
        const hasSubmenu = Boolean(item.items?.length);
        const itemClass = `w-full flex items-center gap-2.5 px-3 py-1.5 text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
          item.danger
            ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
            : `text-gray-700 dark:text-zinc-200 ${accentClasses[accent].menuHover}`
        }`;
        return (
          <div
            key={`${item.label}-${position}`}
            className="relative"
            onMouseEnter={(event) =>
              hasSubmenu ? revealSubmenu(event, position) : setOpenSubmenu(null)
            }
          >
            <button
              role="menuitem"
              aria-haspopup={hasSubmenu || undefined}
              aria-expanded={hasSubmenu ? openSubmenu === position : undefined}
              disabled={item.disabled}
              onClick={(event) => {
                if (hasSubmenu) {
                  revealSubmenu(event, position);
                  return;
                }
                onClose();
                item.onClick?.();
              }}
              className={itemClass}
            >
              {item.icon && <item.icon className="w-4 h-4 flex-shrink-0 opacity-80" />}
              <span className="truncate">{item.label}</span>
              {hasSubmenu && <ChevronRight className="ml-auto w-3.5 h-3.5 opacity-60" />}
            </button>
            {hasSubmenu && openSubmenu === position && !item.disabled && (
              <div
                role="menu"
                className={`absolute -top-1.5 z-[61] ${panelClass} ${
                  submenuSide === 'right' ? 'left-full ml-1' : 'right-full mr-1'
                }`}
              >
                <MenuEntries items={item.items ?? []} accent={accent} onClose={onClose} />
              </div>
            )}
          </div>
        );
      })}
    </>
  );
};

interface ContextMenuProps {
  x: number;
  y: number;
  title?: string;
  accent?: AccentFamily;
  items: ContextMenuItem[];
  onClose: () => void;
}

const AccentContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  title,
  items,
  onClose,
  accent = 'cyan',
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const rect = menu.getBoundingClientRect();
    setPosition({
      left: Math.max(8, Math.min(x, window.innerWidth - rect.width - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - rect.height - 8)),
    });
  }, [x, y]);

  useEffect(() => {
    const close = () => onCloseRef.current();
    const handlePointer = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) close();
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
    };
  }, []);

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      style={{ left: position.left, top: position.top }}
      onContextMenu={(event) => event.preventDefault()}
      className={`fixed z-[60] ${panelClass}`}
    >
      {title && (
        <div className="px-3 pt-1 pb-2 text-[11px] font-bold uppercase tracking-wider text-gray-400 truncate">
          {title}
        </div>
      )}
      <MenuEntries items={items} accent={accent} onClose={onClose} />
    </div>,
    document.body
  );
};

export default AccentContextMenu;
