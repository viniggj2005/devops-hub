import { create } from 'zustand';
import { registerModuleHandoff } from '../appFrame/ModuleHandoff';
import type { JsonIndentStyle, JsonOutputMode } from './functions/JsonTools';

export type ToolId = 'json-formatter' | 'jwt-decoder';

export interface JsonFormatterState {
  input: string;
  sortKeys: boolean;
  mode: JsonOutputMode;
  indent: JsonIndentStyle;
}

export interface JwtDecoderState {
  input: string;
  secretIsBase64: boolean;
  verificationKey: string;
}

interface ToolsSession {
  activeTool: ToolId;
  jwtDecoder: JwtDecoderState;
  jsonFormatter: JsonFormatterState;
}

interface ToolsState extends ToolsSession {
  reset: () => void;
  setActiveTool: (tool: ToolId) => void;
  adoptSession: (session: ToolsSession) => void;
  updateJwtDecoder: (changes: Partial<JwtDecoderState>) => void;
  updateJsonFormatter: (changes: Partial<JsonFormatterState>) => void;
}

const initialSession = (): ToolsSession => ({
  activeTool: 'json-formatter',
  jwtDecoder: { input: '', secretIsBase64: false, verificationKey: '' },
  jsonFormatter: { input: '', sortKeys: false, mode: 'format', indent: '2' },
});

export const useToolsStore = create<ToolsState>(set => ({
  ...initialSession(),
  reset: () => set(initialSession()),
  setActiveTool: activeTool => set({ activeTool }),
  adoptSession: session => set({ ...initialSession(), ...session }),
  updateJwtDecoder: changes => set(state => ({ jwtDecoder: { ...state.jwtDecoder, ...changes } })),
  updateJsonFormatter: changes => set(state => ({ jsonFormatter: { ...state.jsonFormatter, ...changes } })),
}));

registerModuleHandoff('tools', {
  release: () => useToolsStore.getState().reset(),
  adopt: payload => useToolsStore.getState().adoptSession(JSON.parse(payload) as ToolsSession),
  capture: () => {
    const { activeTool, jwtDecoder, jsonFormatter } = useToolsStore.getState();
    return JSON.stringify({ activeTool, jwtDecoder, jsonFormatter } satisfies ToolsSession);
  },
});
