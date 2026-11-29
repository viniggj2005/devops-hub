import { Maximize2, Minimize2, X } from 'lucide-react';
import { useTranslation } from '../../../i18n/useTranslation';
import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FloatingWindowProps {
  title: string;
  layer: number;
  subtitle?: string;
  minWidth?: number;
  minHeight?: number;
  icon?: React.ReactNode;
  footer?: React.ReactNode;
  initialRect: WindowRect;
  children: React.ReactNode;
  headerExtra?: React.ReactNode;
  onClose: () => void;
  onFocus: () => void;
}

type Interaction =
  | { mode: 'move'; startX: number; startY: number; origin: WindowRect }
  | { mode: 'resize'; startX: number; startY: number; origin: WindowRect };

const EDGE_MARGIN = 8;
const VISIBLE_HEADER = 96;
const BASE_LAYER = 30;

const parentBounds = (element: HTMLElement | null) => {
  const parent = element?.parentElement;
  return {
    width: parent?.clientWidth ?? window.innerWidth,
    height: parent?.clientHeight ?? window.innerHeight,
  };
};

const clampRect = (
  rect: WindowRect,
  bounds: { width: number; height: number },
  minWidth: number,
  minHeight: number
): WindowRect => {
  const width = Math.max(minWidth, Math.min(rect.width, bounds.width - EDGE_MARGIN * 2));
  const height = Math.max(minHeight, Math.min(rect.height, bounds.height - EDGE_MARGIN * 2));
  return {
    width,
    height,
    x: Math.min(Math.max(rect.x, VISIBLE_HEADER - width), bounds.width - VISIBLE_HEADER),
    y: Math.min(Math.max(rect.y, 0), Math.max(0, bounds.height - 40)),
  };
};

const FloatingWindow: React.FC<FloatingWindowProps> = ({
  icon,
  title,
  layer,
  footer,
  subtitle,
  children,
  initialRect,
  headerExtra,
  minWidth = 320,
  minHeight = 200,
  onClose,
  onFocus,
}) => {
  const { dictionary } = useTranslation();
  const windowRef = useRef<HTMLDivElement>(null);
  const interactionRef = useRef<Interaction | null>(null);
  const [rect, setRect] = useState(initialRect);
  const [maximized, setMaximized] = useState(false);

  useLayoutEffect(() => {
    setRect((current) => clampRect(current, parentBounds(windowRef.current), minWidth, minHeight));
  }, [minWidth, minHeight]);

  const startInteraction = useCallback(
    (event: React.PointerEvent, mode: Interaction['mode']) => {
      if (event.button !== 0 || maximized) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      interactionRef.current = { mode, startX: event.clientX, startY: event.clientY, origin: rect };
    },
    [maximized, rect]
  );

  const handlePointerMove = (event: React.PointerEvent) => {
    const interaction = interactionRef.current;
    if (!interaction) return;
    const deltaX = event.clientX - interaction.startX;
    const deltaY = event.clientY - interaction.startY;
    const { origin } = interaction;
    const nextRect =
      interaction.mode === 'move'
        ? { ...origin, x: origin.x + deltaX, y: origin.y + deltaY }
        : { ...origin, width: origin.width + deltaX, height: origin.height + deltaY };
    setRect(clampRect(nextRect, parentBounds(windowRef.current), minWidth, minHeight));
  };

  const finishInteraction = (event: React.PointerEvent) => {
    if (!interactionRef.current) return;
    interactionRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const frameStyle: React.CSSProperties = maximized
    ? {
        left: EDGE_MARGIN,
        top: EDGE_MARGIN,
        right: EDGE_MARGIN,
        bottom: EDGE_MARGIN,
        zIndex: BASE_LAYER + layer,
      }
    : {
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
        zIndex: BASE_LAYER + layer,
      };

  return (
    <div
      ref={windowRef}
      role="dialog"
      aria-label={title}
      style={frameStyle}
      onPointerDownCapture={onFocus}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
      className="pointer-events-auto absolute flex flex-col rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900 shadow-2xl shadow-black/20 overflow-hidden"
    >
      <div
        onPointerDown={(event) => startInteraction(event, 'move')}
        onPointerMove={handlePointerMove}
        onPointerUp={finishInteraction}
        onDoubleClick={() => setMaximized((current) => !current)}
        className={`flex-none flex items-center gap-2 h-10 pl-3 pr-1.5 border-b border-gray-100 dark:border-white/5 bg-gray-50/80 dark:bg-white/[0.03] select-none ${maximized ? '' : 'cursor-move'}`}
      >
        {icon}
        <span className="text-xs font-semibold text-gray-900 dark:text-white truncate">
          {title}
        </span>
        {subtitle && (
          <span className="text-[11px] font-mono text-gray-400 dark:text-zinc-500 truncate">
            {subtitle}
          </span>
        )}
        <div
          className="ml-auto flex items-center gap-0.5"
          onPointerDown={(event) => event.stopPropagation()}
        >
          {headerExtra}
          <button
            onClick={() => setMaximized((current) => !current)}
            title={maximized ? dictionary.app.window.restore : dictionary.app.window.maximize}
            className="h-7 w-7 flex items-center justify-center rounded-md text-gray-400 hover:text-gray-700 dark:hover:text-zinc-200 hover:bg-gray-200/60 dark:hover:bg-white/10"
          >
            {maximized ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            onClick={onClose}
            title={dictionary.app.window.closeWindow}
            className="h-7 w-7 flex items-center justify-center rounded-md text-gray-400 hover:text-rose-500 hover:bg-rose-500/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
      <div className="flex-1 min-h-0 flex flex-col">{children}</div>
      {footer && (
        <div className="flex-none flex items-center gap-2 px-3 py-2 border-t border-gray-100 dark:border-white/5 bg-gray-50/80 dark:bg-white/[0.03]">
          {footer}
        </div>
      )}
      {!maximized && (
        <div
          onPointerDown={(event) => startInteraction(event, 'resize')}
          onPointerMove={handlePointerMove}
          onPointerUp={finishInteraction}
          className="absolute right-0 bottom-0 w-4 h-4 cursor-se-resize"
        >
          <svg
            viewBox="0 0 10 10"
            className="absolute right-1 bottom-1 w-2.5 h-2.5 text-gray-300 dark:text-zinc-600"
          >
            <path d="M9 1 L1 9 M9 5 L5 9" stroke="currentColor" strokeWidth="1.2" fill="none" />
          </svg>
        </div>
      )}
    </div>
  );
};

export default FloatingWindow;
