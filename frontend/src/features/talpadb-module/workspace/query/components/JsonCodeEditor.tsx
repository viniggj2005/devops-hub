import { basicSetup } from 'codemirror';
import { json } from '@codemirror/lang-json';
import { indentWithTab } from '@codemirror/commands';
import { keymap, EditorView } from '@codemirror/view';
import { useTheme } from '../../../../../hooks/use-theme';
import React, { useEffect, useMemo, useRef } from 'react';
import { Compartment, EditorState, Prec } from '@codemirror/state';
import { buildCodeEditorTheme } from '../../../../shared/functions/CodeEditorTheme';
import { useGeneralConfigsStore } from '../../../../settings/store/GeneralConfigsStore';
import { resolveSqlEditorColors } from '../../../../settings/constants/SqlEditorThemePresets';

interface JsonCodeEditorProps {
  value: string;
  readOnly?: boolean;
  autoFocus?: boolean;
  className?: string;
  onSubmit?: () => void;
  onChange?: (value: string) => void;
}

const JsonCodeEditor: React.FC<JsonCodeEditorProps> = ({
  value,
  onSubmit,
  onChange,
  className = '',
  readOnly = false,
  autoFocus = false,
}) => {
  const { theme } = useTheme();
  const editorTheme = useGeneralConfigsStore((state) => state.sqlEditorTheme);
  const moduleConfig = useGeneralConfigsStore((state) => state.modules['talpadb']);
  const customTheme = moduleConfig.theme === 'custom' ? moduleConfig.customTheme : null;
  const editorColors = useMemo(
    () => resolveSqlEditorColors(editorTheme, theme === 'dark', customTheme),
    [editorTheme, theme, customTheme]
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const callbacks = useRef({ onSubmit, onChange });
  callbacks.current = { onSubmit, onChange };
  const themeCompartment = useMemo(() => new Compartment(), []);

  useEffect(() => {
    const view = new EditorView({
      parent: containerRef.current as HTMLDivElement,
      state: EditorState.create({
        doc: value,
        extensions: [
          Prec.highest(
            keymap.of([
              {
                key: 'Mod-Enter',
                run: () => {
                  callbacks.current.onSubmit?.();
                  return true;
                },
              },
            ])
          ),
          basicSetup,
          json(),
          keymap.of([indentWithTab]),
          EditorView.lineWrapping,
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
          themeCompartment.of(buildCodeEditorTheme(editorColors, editorTheme.fontSize)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) callbacks.current.onChange?.(update.state.doc.toString());
          }),
        ],
      }),
    });
    viewRef.current = view;
    if (autoFocus) {
      view.focus();
      view.dispatch({ selection: { anchor: view.state.doc.length } });
    }
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: themeCompartment.reconfigure(buildCodeEditorTheme(editorColors, editorTheme.fontSize)),
    });
  }, [editorColors, editorTheme.fontSize, themeCompartment]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.state.doc.toString() === value) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  }, [value]);

  return (
    <div
      ref={containerRef}
      className={`overflow-hidden rounded-xl border border-gray-200 dark:border-white/10 focus-within:border-cyan-500 focus-within:ring-2 focus-within:ring-cyan-500/20 ${className}`}
    />
  );
};

export default JsonCodeEditor;
