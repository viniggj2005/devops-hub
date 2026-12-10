import { basicSetup } from 'codemirror';
import { useTheme } from '../../../hooks/use-theme';
import { indentWithTab } from '@codemirror/commands';
import React, { useEffect, useMemo, useRef } from 'react';
import { lintGutter, setDiagnostics } from '@codemirror/lint';
import { Compartment, EditorState, Extension } from '@codemirror/state';
import { buildCodeEditorTheme } from '../../shared/functions/CodeEditorTheme';
import { useGeneralConfigsStore } from '../../settings/store/GeneralConfigsStore';
import { keymap, EditorView, placeholder as placeholderText } from '@codemirror/view';
import { resolveSqlEditorColors } from '../../settings/constants/SqlEditorThemePresets';

export interface EditorErrorMark {
  offset: number;
  message: string;
}

export interface ToolCodeEditorHandle {
  focusOffset: (offset: number) => void;
}

interface ToolCodeEditorProps {
  value: string;
  language: Extension;
  readOnly?: boolean;
  className?: string;
  placeholder?: string;
  errorMark?: EditorErrorMark | null;
  onChange?: (value: string) => void;
}

const ToolCodeEditor = React.forwardRef<ToolCodeEditorHandle, ToolCodeEditorProps>(({
  value,
  language,
  onChange,
  errorMark,
  placeholder = '',
  className = '',
  readOnly = false,
}, handleRef) => {
  const { theme } = useTheme();
  const editorTheme = useGeneralConfigsStore(state => state.sqlEditorTheme);
  const editorColors = useMemo(() => resolveSqlEditorColors(editorTheme, theme === 'dark'), [editorTheme, theme]);
  const viewRef = useRef<EditorView | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const themeCompartment = useMemo(() => new Compartment(), []);
  const placeholderCompartment = useMemo(() => new Compartment(), []);

  React.useImperativeHandle(handleRef, () => ({
    focusOffset: offset => {
      const view = viewRef.current;
      if (!view) return;
      const anchor = Math.min(offset, view.state.doc.length);
      view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) });
      view.focus();
    },
  }), []);

  useEffect(() => {
    const view = new EditorView({
      parent: containerRef.current as HTMLDivElement,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          language,
          lintGutter(),
          keymap.of([indentWithTab]),
          EditorView.lineWrapping,
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
          placeholderCompartment.of(placeholderText(placeholder)),
          themeCompartment.of(buildCodeEditorTheme(editorColors, editorTheme.fontSize)),
          EditorView.updateListener.of(update => {
            if (update.docChanged) onChangeRef.current?.(update.state.doc.toString());
          }),
        ],
      }),
    });
    viewRef.current = view;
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
    viewRef.current?.dispatch({ effects: placeholderCompartment.reconfigure(placeholderText(placeholder)) });
  }, [placeholder, placeholderCompartment]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.state.doc.toString() === value) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const documentLength = view.state.doc.length;
    const diagnostics = errorMark && documentLength > 0
      ? [{
        severity: 'error' as const,
        message: errorMark.message,
        from: Math.min(errorMark.offset, documentLength),
        to: Math.min(errorMark.offset + 1, documentLength),
      }]
      : [];
    view.dispatch(setDiagnostics(view.state, diagnostics));
  }, [errorMark, value]);

  return (
    <div
      ref={containerRef}
      className={`overflow-hidden rounded-xl border border-gray-200 dark:border-white/10 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 ${className}`}
    />
  );
});

export default ToolCodeEditor;
