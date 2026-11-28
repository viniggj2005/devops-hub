import { useTranslation } from '../../../i18n/useTranslation';
import React, { useEffect, useRef, useState } from 'react';
import { startDrag } from '../../../shared/functions/DragFunctions';
import type { PanelLayout } from '../../../../interfaces/GeneralConfigsInterfaces';

interface SplitPaneProps {
  storageKey: string;
  layout: PanelLayout;
  request: React.ReactNode;
  response: React.ReactNode;
  defaultRatio?: number;
}

const minimumRatio = 0.15;
const maximumRatio = 0.85;
const besideDefaultRatio = 0.5;

const clampRatio = (ratio: number) => Math.min(maximumRatio, Math.max(minimumRatio, ratio));

const readRatio = (storageKey: string, fallback: number) => {
  try {
    const stored = Number(localStorage.getItem(storageKey));
    return stored > 0 ? clampRatio(stored) : fallback;
  } catch {
    return fallback;
  }
};

const ResizablePanes: React.FC<Required<SplitPaneProps>> = ({ request, response, layout, storageKey, defaultRatio }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const { dictionary } = useTranslation();
  const [ratio, setRatio] = useState(() => readRatio(storageKey, defaultRatio));
  const beside = layout === 'beside';

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, String(ratio));
    } catch {
      return;
    }
  }, [ratio, storageKey]);

  const startResize = (event: React.MouseEvent) => {
    const container = containerRef.current;
    if (!container) return;
    const startRatio = ratio;
    const { width, height } = container.getBoundingClientRect();
    if (beside) startDrag(event, 'col-resize', (deltaX) => setRatio(clampRatio(startRatio + deltaX / width)));
    else startDrag(event, 'row-resize', (_, deltaY) => setRatio(clampRatio(startRatio + deltaY / height)));
  };

  const requestSize = `${ratio * 100}%`;

  return (
    <div ref={containerRef} className={`h-full flex min-h-0 min-w-0 ${beside ? 'flex-row' : 'flex-col'}`}>
      <div style={beside ? { width: requestSize } : { height: requestSize }} className="min-h-0 min-w-0 flex flex-col">
        {request}
      </div>
      <div
        onMouseDown={startResize}
        onDoubleClick={() => setRatio(defaultRatio)}
        title={dictionary.vulpes.common.resizeRestoreHint}
        className={`flex-shrink-0 group flex items-center justify-center bg-gray-50 dark:bg-zinc-950/40 border-gray-200 dark:border-white/5 ${
          beside ? 'w-2 cursor-col-resize border-x' : 'h-2 cursor-row-resize border-y'
        }`}
      >
        <div className={`rounded-full bg-gray-300 dark:bg-white/10 group-hover:bg-amber-500/70 transition-colors ${beside ? 'h-10 w-0.5' : 'w-10 h-0.5'}`} />
      </div>
      <div className="flex-1 min-h-0 min-w-0 flex flex-col">{response}</div>
    </div>
  );
};

const SplitPane: React.FC<SplitPaneProps> = ({ layout, storageKey, defaultRatio = 0.5, ...panes }) => {
  const beside = layout === 'beside';
  const layoutStorageKey = beside ? `${storageKey}-beside` : storageKey;

  return (
    <ResizablePanes
      {...panes}
      layout={layout}
      key={layoutStorageKey}
      storageKey={layoutStorageKey}
      defaultRatio={beside ? besideDefaultRatio : defaultRatio}
    />
  );
};

export default SplitPane;
