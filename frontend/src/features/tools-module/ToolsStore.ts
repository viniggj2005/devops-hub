import { create } from 'zustand';
import { registerModuleHandoff } from '../appFrame/ModuleHandoff';
import type { JwtEncodeAlgorithm } from './functions/JwtSignature';
import type { JsonIndentStyle, JsonOutputMode } from './functions/JsonTools';

export type ToolId = 'json-formatter' | 'jwt-decoder';

export type JwtToolMode = 'decode' | 'encode';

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

export interface JwtEncoderState {
  header: string;
  payload: string;
  signingKey: string;
  secretIsBase64: boolean;
  algorithm: JwtEncodeAlgorithm;
}

interface ToolsSession {
  activeTool: ToolId;
  jwtMode: JwtToolMode;
  jwtDecoder: JwtDecoderState;
  jwtEncoder: JwtEncoderState;
  jsonFormatter: JsonFormatterState;
}

interface ToolsState extends ToolsSession {
  reset: () => void;
  setActiveTool: (tool: ToolId) => void;
  setJwtMode: (mode: JwtToolMode) => void;
  adoptSession: (session: ToolsSession) => void;
  updateJwtDecoder: (changes: Partial<JwtDecoderState>) => void;
  updateJwtEncoder: (changes: Partial<JwtEncoderState>) => void;
  updateJsonFormatter: (changes: Partial<JsonFormatterState>) => void;
}

export const defaultJwtEncoderState = (): JwtEncoderState => ({
  signingKey: '',
  algorithm: 'HS256',
  secretIsBase64: false,
  header: JSON.stringify({ alg: 'HS256', typ: 'JWT' }, null, 2),
  payload: JSON.stringify({ sub: '1234567890', name: 'DevOps Hub', iat: Math.floor(Date.now() / 1000) }, null, 2),
});

const initialSession = (): ToolsSession => ({
  jwtMode: 'decode',
  activeTool: 'json-formatter',
  jwtEncoder: defaultJwtEncoderState(),
  jwtDecoder: { input: '', secretIsBase64: false, verificationKey: '' },
  jsonFormatter: { input: '', sortKeys: false, mode: 'format', indent: '2' },
});

export const useToolsStore = create<ToolsState>(set => ({
  ...initialSession(),
  reset: () => set(initialSession()),
  setJwtMode: jwtMode => set({ jwtMode }),
  setActiveTool: activeTool => set({ activeTool }),
  adoptSession: session => set({ ...initialSession(), ...session }),
  updateJwtDecoder: changes => set(state => ({ jwtDecoder: { ...state.jwtDecoder, ...changes } })),
  updateJwtEncoder: changes => set(state => ({ jwtEncoder: { ...state.jwtEncoder, ...changes } })),
  updateJsonFormatter: changes => set(state => ({ jsonFormatter: { ...state.jsonFormatter, ...changes } })),
}));

registerModuleHandoff('tools', {
  release: () => useToolsStore.getState().reset(),
  adopt: payload => useToolsStore.getState().adoptSession(JSON.parse(payload) as ToolsSession),
  capture: () => {
    const { activeTool, jwtMode, jwtDecoder, jwtEncoder, jsonFormatter } = useToolsStore.getState();
    return JSON.stringify({ activeTool, jwtMode, jwtDecoder, jwtEncoder, jsonFormatter } satisfies ToolsSession);
  },
});
