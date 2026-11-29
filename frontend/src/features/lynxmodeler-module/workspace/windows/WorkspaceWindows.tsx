import React from 'react';
import DiffWindow from './DiffWindow';
import TableWindow from './TableWindow';
import TypesWindow from './TypesWindow';
import ExportWindow from './ExportWindow';
import SchemasWindow from './SchemasWindow';
import RelationWindow from './RelationWindow';
import ForeignKeyWindow from './ForeignKeyWindow';
import { useLynxModelerStore } from '../../LynxModelerStore';
import type { WindowRect } from '../../../shared/components/windows/FloatingWindow';
import type { EditorWindow } from '../../../../interfaces/LynxModelerInterfaces';

const CASCADE_STEP = 28;
const CASCADE_LIMIT = 8;
const ORIGIN = { x: 48, y: 20 };

const windowSizes: Record<EditorWindow['kind'], Pick<WindowRect, 'width' | 'height'>> = {
  diff: { width: 1080, height: 640 },
  export: { width: 860, height: 600 },
  types: { width: 820, height: 540 },
  table: { width: 980, height: 560 },
  schemas: { width: 460, height: 420 },
  relation: { width: 540, height: 600 },
  foreignKey: { width: 560, height: 580 },
};

const initialRectOf = (editorWindow: EditorWindow, position: number): WindowRect => {
  const offset = (position % CASCADE_LIMIT) * CASCADE_STEP;
  return { x: ORIGIN.x + offset, y: ORIGIN.y + offset, ...windowSizes[editorWindow.kind] };
};

const renderWindow = (editorWindow: EditorWindow, initialRect: WindowRect) => {
  switch (editorWindow.kind) {
    case 'diff':
      return <DiffWindow editorWindow={editorWindow} initialRect={initialRect} />;
    case 'types':
      return <TypesWindow editorWindow={editorWindow} initialRect={initialRect} />;
    case 'table':
      return <TableWindow editorWindow={editorWindow} initialRect={initialRect} />;
    case 'schemas':
      return <SchemasWindow editorWindow={editorWindow} initialRect={initialRect} />;
    case 'relation':
      return <RelationWindow editorWindow={editorWindow} initialRect={initialRect} />;
    case 'export':
      return <ExportWindow editorWindow={editorWindow} initialRect={initialRect} />;
    case 'foreignKey':
      return <ForeignKeyWindow editorWindow={editorWindow} initialRect={initialRect} />;
  }
};

const WorkspaceWindows: React.FC = () => {
  const windows = useLynxModelerStore((state) => state.windows);

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {windows.map((editorWindow, position) => (
        <React.Fragment key={editorWindow.id}>
          {renderWindow(editorWindow, initialRectOf(editorWindow, position))}
        </React.Fragment>
      ))}
    </div>
  );
};

export default WorkspaceWindows;
