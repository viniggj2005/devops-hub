import { basicSetup } from 'codemirror';
import { currentDictionary } from '../../../../i18n/TranslateError';
import { indentWithTab } from '@codemirror/commands';
import { useTheme } from '../../../../../hooks/use-theme';
import { sql, type SQLNamespace } from '@codemirror/lang-sql';
import { formatSql } from '../../../functions/SqlFormatting';
import { engineInfo } from '../../../functions/DatabaseEngines';
import { Compartment, EditorState, Prec } from '@codemirror/state';
import { diagnosticCount, setDiagnostics } from '@codemirror/lint';
import type { DatabaseEngine } from '../../../../../interfaces/TalpadbInterfaces';
import { buildCodeEditorTheme } from '../../../../shared/functions/CodeEditorTheme';
import { useGeneralConfigsStore } from '../../../../settings/store/GeneralConfigsStore';
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { resolveSqlEditorColors } from '../../../../settings/constants/SqlEditorThemePresets';
import {
  keymap,
  Decoration,
  EditorView,
  ViewPlugin,
  MatchDecorator,
  type ViewUpdate,
  type DecorationSet,
  placeholder as placeholderExtension,
} from '@codemirror/view';

export interface SqlEditorHandle {
  focus: () => void;
  format: () => void;
  getValue: () => string;
  setValue: (value: string) => void;
  getSelection: () => { text: string; from: number; to: number };
  markError: (position: number | null, message?: string) => void;
}

interface SqlEditorProps {
  readOnly?: boolean;
  onRun?: () => void;
  onSave?: () => void;
  onFormat?: () => void;
  placeholder?: string;
  initialValue?: string;
  schema?: SQLNamespace;
  defaultSchema?: string;
  engine?: DatabaseEngine;
  onChange?: (value: string) => void;
  onExplain?: (analyze: boolean) => void;
}

const sqlVariableMark = Decoration.mark({
  class: 'rounded bg-amber-500/15 px-0.5 font-semibold text-amber-400 ring-1 ring-amber-500/30',
});

const sqlVariableMatcher = new MatchDecorator({
  regexp: /\$[1-9]\d{0,2}\b/g,
  decoration: sqlVariableMark,
});

const sqlVariableHighlightExtension = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(editorView: EditorView) {
      this.decorations = sqlVariableMatcher.createDeco(editorView);
    }
    update(viewUpdate: ViewUpdate) {
      this.decorations = sqlVariableMatcher.updateDeco(viewUpdate, this.decorations);
    }
  },
  {
    decorations: (pluginInstance) => pluginInstance.decorations,
  }
);

const SqlEditor = forwardRef<SqlEditorHandle, SqlEditorProps>(
  (
    {
      onRun,
      schema,
      onSave,
      onFormat,
      onChange,
      onExplain,
      placeholder,
      readOnly = false,
      initialValue = '',
      engine = 'postgres',
      defaultSchema = 'public',
    },
    ref
  ) => {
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
    const engineRef = useRef(engine);
    const callbacks = useRef({ onRun, onSave, onFormat, onChange, onExplain });
    engineRef.current = engine;
    callbacks.current = { onRun, onSave, onFormat, onChange, onExplain };
    const compartments = useMemo(
      () => ({
        theme: new Compartment(),
        language: new Compartment(),
        readOnly: new Compartment(),
      }),
      []
    );

    useEffect(() => {
      const runCommand = (command: () => void) => () => {
        command();
        return true;
      };

      const view = new EditorView({
        parent: containerRef.current as HTMLDivElement,
        state: EditorState.create({
          doc: initialValue,
          extensions: [
            Prec.highest(
              keymap.of([
                { key: 'Mod-Enter', run: runCommand(() => callbacks.current.onRun?.()) },
                {
                  key: 'F5',
                  run: runCommand(() => callbacks.current.onRun?.()),
                  preventDefault: true,
                },
                {
                  key: 'F7',
                  run: runCommand(() => callbacks.current.onExplain?.(false)),
                  preventDefault: true,
                },
                {
                  key: 'Shift-F7',
                  run: runCommand(() => callbacks.current.onExplain?.(true)),
                  preventDefault: true,
                },
                {
                  key: 'Mod-s',
                  run: runCommand(() => callbacks.current.onSave?.()),
                  preventDefault: true,
                },
                {
                  key: 'Shift-Alt-f',
                  run: runCommand(() => callbacks.current.onFormat?.()),
                  preventDefault: true,
                },
              ])
            ),
            basicSetup,
            keymap.of([indentWithTab]),
            sqlVariableHighlightExtension,
            compartments.language.of(
              sql({ dialect: engineInfo(engine).dialect, upperCaseKeywords: true, schema, defaultSchema })
            ),
            compartments.theme.of(buildCodeEditorTheme(editorColors, editorTheme.fontSize)),
            compartments.readOnly.of([
              EditorState.readOnly.of(readOnly),
              EditorView.editable.of(!readOnly),
            ]),
            placeholder ? placeholderExtension(placeholder) : [],
            EditorView.updateListener.of((update) => {
              if (update.docChanged) {
                callbacks.current.onChange?.(update.state.doc.toString());
                if (diagnosticCount(update.state) > 0) {
                  queueMicrotask(() => update.view.dispatch(setDiagnostics(update.view.state, [])));
                }
              }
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
        effects: compartments.theme.reconfigure(buildCodeEditorTheme(editorColors, editorTheme.fontSize)),
      });
    }, [editorColors, editorTheme.fontSize, compartments]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: compartments.language.reconfigure(
          sql({ dialect: engineInfo(engine).dialect, upperCaseKeywords: true, schema, defaultSchema })
        ),
      });
    }, [engine, schema, defaultSchema, compartments]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: compartments.readOnly.reconfigure([
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
        ]),
      });
    }, [readOnly, compartments]);

    useImperativeHandle(
      ref,
      () => ({
        getValue: () => viewRef.current?.state.doc.toString() ?? '',
        setValue: (value: string) => {
          const view = viewRef.current;
          if (!view) return;
          view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
        },
        getSelection: () => {
          const view = viewRef.current;
          if (!view) return { text: '', from: 0, to: 0 };
          const range = view.state.selection.main;
          return {
            text: view.state.sliceDoc(range.from, range.to),
            from: range.from,
            to: range.to,
          };
        },
        format: () => {
          const view = viewRef.current;
          if (!view || view.state.readOnly) return;
          const range = view.state.selection.main;
          const from = range.empty ? 0 : range.from;
          const to = range.empty ? view.state.doc.length : range.to;
          const source = view.state.sliceDoc(from, to);
          if (!source.trim()) return;
          const formatted = formatSql(source, engineRef.current);
          if (formatted === source) return;
          view.dispatch({
            changes: { from, to, insert: formatted },
            selection: range.empty ? undefined : { anchor: from, head: from + formatted.length },
            scrollIntoView: true,
          });
        },
        focus: () => viewRef.current?.focus(),
        markError: (position: number | null, message = currentDictionary().talpadb.messages.errorSeverity) => {
          const view = viewRef.current;
          if (!view) return;
          if (position === null) {
            view.dispatch(setDiagnostics(view.state, []));
            return;
          }
          const length = view.state.doc.length;
          const from = Math.max(0, Math.min(position, length));
          const line = view.state.doc.lineAt(from);
          const word = /^[\w$."]+/.exec(line.text.slice(from - line.from));
          const to = Math.min(length, from + Math.max(1, word ? word[0].length : 1));
          view.dispatch(setDiagnostics(view.state, [{ from, to, severity: 'error', message }]));
          view.dispatch({ selection: { anchor: from }, scrollIntoView: true });
        },
      }),
      []
    );

    const stopGlobalShortcuts = (event: React.KeyboardEvent) => {
      if (event.key === 'F5') event.stopPropagation();
    };

    return (
      <div
        ref={containerRef}
        onKeyDown={stopGlobalShortcuts}
        className="h-full w-full overflow-hidden"
      />
    );
  }
);

export default SqlEditor;
