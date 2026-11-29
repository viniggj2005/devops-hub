import type { WindowRect } from '../../../shared/components/windows/FloatingWindow';
import type { EditorWindow } from '../../../../interfaces/LynxModelerInterfaces';

export interface WindowProps<Kind extends EditorWindow['kind']> {
  initialRect: WindowRect;
  editorWindow: Extract<EditorWindow, { kind: Kind }>;
}
