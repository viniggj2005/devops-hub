import { basicSetup } from 'codemirror';
import { xml } from '@codemirror/lang-xml';
import { html } from '@codemirror/lang-html';
import { useTheme } from '../../../../hooks/use-theme';
import { formatMessage } from '../../../i18n/Languages';
import { javascript } from '@codemirror/lang-javascript';
import { json, jsonLanguage } from '@codemirror/lang-json';
import { currentDictionary } from '../../../i18n/TranslateError';
import { indentWithTab, toggleComment } from '@codemirror/commands';
import type { RawLanguage } from '../../../../interfaces/VulpesInterfaces';
import { buildCodeEditorTheme } from '../../../shared/functions/CodeEditorTheme';
import { useGeneralConfigsStore } from '../../../settings/store/GeneralConfigsStore';
import { resolveSqlEditorColors } from '../../../settings/constants/SqlEditorThemePresets';
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useVariableScope, type VariableScopeValue } from '../../contexts/VariableScopeContext';
import { Annotation, Compartment, EditorSelection, EditorState, Prec, RangeSetBuilder } from '@codemirror/state';
import { autocompletion, startCompletion, type Completion, type CompletionResult, type CompletionContext } from '@codemirror/autocomplete';
import { keymap, Decoration, EditorView, ViewPlugin, ViewUpdate, DecorationSet, hoverTooltip, MatchDecorator, placeholder as placeholderExtension } from '@codemirror/view';
import { editorSearch, searchSummary, applySearchTerm, selectSearchMatch, searchSummaryChanged, type SearchSummary, type SearchDirection } from '../../functions/EditorSearch';
import { buildSuggestions, describeVariable, filterSuggestions, findVariableQuery, isResponseVariable, suggestionKindLabel, variableStatusLabel, suggestionInsertion } from '../../functions/VariableSuggestions';

export type CodeLanguage = RawLanguage | 'graphql';

export interface CodeEditorHandle {
  selectMatch: (direction: SearchDirection) => void;
}

interface CodeEditorProps {
  value: string;
  readOnly?: boolean;
  onRun?: () => void;
  onSave?: () => void;
  onFind?: () => void;
  placeholder?: string;
  searchQuery?: string;
  lineWrapping?: boolean;
  language?: CodeLanguage;
  onChange?: (value: string) => void;
  onSearchChange?: (summary: SearchSummary) => void;
}

const externalChange = Annotation.define<boolean>();
const scopeRefreshAnnotation = Annotation.define<boolean>();

const definedDecoration = Decoration.mark({ class: 'cm-vulpes-variable cm-vulpes-variable-defined' });
const dynamicDecoration = Decoration.mark({ class: 'cm-vulpes-variable cm-vulpes-variable-dynamic' });
const missingDecoration = Decoration.mark({ class: 'cm-vulpes-variable cm-vulpes-variable-missing' });
const responseDecoration = Decoration.mark({ class: 'cm-vulpes-variable cm-vulpes-variable-response' });

const buildVariableDecorations = (view: EditorView, scope: VariableScopeValue): DecorationSet => {
  const builder = new RangeSetBuilder<Decoration>();
  const pattern = /\{\{([^{}\r\n]+)\}\}/g;
  for (const { from, to } of view.visibleRanges) {
    const slice = view.state.doc.sliceString(from, to);
    pattern.lastIndex = 0;
    let match = pattern.exec(slice);
    while (match !== null) {
      const start = from + match.index;
      const end = start + match[0].length;
      const name = match[1].trim();
      const info = describeVariable(name, scope.variables, scope.requests, false, scope.responsesByItemId);
      const deco =
        info.status === 'dynamic'
          ? dynamicDecoration
          : info.status === 'response'
            ? responseDecoration
            : info.status === 'defined'
              ? definedDecoration
              : missingDecoration;
      builder.add(start, end, deco);
      match = pattern.exec(slice);
    }
  }
  return builder.finish();
};

const createVariableHighlighter = (scopeRef: React.MutableRefObject<VariableScopeValue>) =>
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = buildVariableDecorations(view, scopeRef.current);
      }
      update(update: ViewUpdate) {
        const refreshed = update.transactions.some((tr) => tr.annotation(scopeRefreshAnnotation));
        if (update.docChanged || update.viewportChanged || refreshed) {
          this.decorations = buildVariableDecorations(update.view, scopeRef.current);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations }
  );

const variableBraceInputHandler = EditorView.inputHandler.of((view, from, to, text) => {
  if (view.state.readOnly || from !== to) return false;

  if (text === '}' && view.state.doc.sliceString(to, to + 1) === '}') {
    const line = view.state.doc.lineAt(from);
    const beforeInLine = line.text.slice(0, from - line.from);
    if (beforeInLine.includes('{{')) {
      view.dispatch({
        selection: EditorSelection.cursor(from + 1),
        userEvent: 'input.type',
      });
      return true;
    }
  }

  if (text !== '{' || from < 1) return false;
  const beforeChar = view.state.doc.sliceString(from - 1, from);
  const prevBeforeChar = from >= 2 ? view.state.doc.sliceString(from - 2, from - 1) : '';
  if (beforeChar !== '{' || prevBeforeChar === '{') return false;

  const afterText = view.state.doc.sliceString(to, to + 2);
  let insertText = '{}}';
  if (afterText.startsWith('}}')) {
    insertText = '{';
  } else if (afterText.startsWith('}')) {
    insertText = '{}';
  }

  view.dispatch({
    changes: { from, to, insert: insertText },
    selection: EditorSelection.cursor(from + 1),
    userEvent: 'input.type',
  });
  startCompletion(view);
  return true;
});

const createVariableHoverTooltip = (scopeRef: React.MutableRefObject<VariableScopeValue>) =>
  hoverTooltip((view, pos) => {
    const line = view.state.doc.lineAt(pos);
    const pattern = /\{\{([^{}\r\n]+)\}\}/g;
    let match = pattern.exec(line.text);
    while (match !== null) {
      const from = line.from + match.index;
      const to = from + match[0].length;
      if (pos >= from && pos <= to) {
        const rawName = match[1].trim();
        const scope = scopeRef.current;
        const info = describeVariable(rawName, scope.variables, scope.requests, false, scope.responsesByItemId);
        return {
          pos: from,
          end: to,
          above: true,
          create() {
            const dom = document.createElement('div');
            dom.className = 'cm-vulpes-tooltip';

            const header = document.createElement('div');
            header.className = 'cm-vulpes-tooltip-header';

            const title = document.createElement('code');
            title.className = 'cm-vulpes-tooltip-title';
            title.textContent = isResponseVariable(rawName) ? '$response' : `{{${rawName}}}`;

            const badge = document.createElement('span');
            badge.className = `cm-vulpes-tooltip-badge cm-vulpes-tooltip-badge-${info.status}`;
            badge.textContent = variableStatusLabel(info);

            header.appendChild(title);
            header.appendChild(badge);
            dom.appendChild(header);

            const body = document.createElement('div');
            body.className = 'cm-vulpes-tooltip-body';
            body.textContent = info.value;
            dom.appendChild(body);

            if (info.preview !== undefined) {
              const preview = document.createElement('div');
              preview.className = 'cm-vulpes-tooltip-preview';
              preview.textContent = formatMessage(currentDictionary().vulpes.variables.currentValue, { value: info.preview || currentDictionary().vulpes.variables.empty });
              dom.appendChild(preview);
            }

            if (isResponseVariable(rawName)) {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'cm-vulpes-tooltip-btn';
              btn.textContent = currentDictionary().vulpes.variables.configureLink;
              btn.onclick = (event) => {
                event.preventDefault();
                scope.openResponseBuilder({
                  initialExpression: rawName,
                  onApply: (expression: string) => {
                    view.dispatch({
                      changes: { from, to, insert: expression },
                    });
                  },
                });
              };
              dom.appendChild(btn);
            }

            return { dom };
          },
        };
      }
      match = pattern.exec(line.text);
    }
    return null;
  });

const createVariableCompletionSource =
  (scopeRef: React.MutableRefObject<VariableScopeValue>) => {
    const buildResult = (context: CompletionContext, forceExplicit: boolean): CompletionResult | null => {
      const docText = context.state.doc.toString();
      const queryState = findVariableQuery(docText, context.pos, forceExplicit || context.explicit);
      if (!queryState) return null;

      const scope = scopeRef.current;
      const allSuggestions = buildSuggestions(
        scope.variables,
        scope.requests,
        scope.responsesByItemId
      );
      const filtered = filterSuggestions(allSuggestions, queryState.query);

      const options: Completion[] = [];

      if (scope.requests.length > 0) {
        options.push({
          label: currentDictionary().vulpes.variables.linkResponseOption,
          detail: currentDictionary().vulpes.variables.visualBuilder,
          info: currentDictionary().vulpes.variables.linkResponseInfo,
          boost: 99,
          apply: (view, _completion, mappedFrom, mappedTo) => {
            const currentPos = view.state.selection.main.head;
            const currentDoc = view.state.doc.toString();
            const liveQuery = findVariableQuery(currentDoc, currentPos, true) ?? {
              from: mappedFrom,
              to: mappedTo,
              query: '',
            };
            scope.openResponseBuilder({
              onApply: (expression: string) => {
                view.dispatch({
                  changes: {
                    from: liveQuery.from,
                    to: liveQuery.to,
                    insert: expression,
                  },
                });
                view.focus();
              },
            });
          },
        });
      }

      for (const suggestion of filtered) {
        options.push({
          label: suggestion.label,
          detail: `${suggestionKindLabel(suggestion.kind)} · ${suggestion.detail}`,
          apply: (view, _completion, mappedFrom, mappedTo) => {
            const currentPos = view.state.selection.main.head;
            const currentDoc = view.state.doc.toString();
            const liveQuery = findVariableQuery(currentDoc, currentPos, true) ?? {
              from: mappedFrom,
              to: mappedTo,
              query: '',
            };
            const { insert, from, to, cursor } = suggestionInsertion(liveQuery, suggestion);
            view.dispatch({
              changes: { from, to, insert },
              selection: { anchor: cursor },
            });
          },
        });
      }

      const wasExplicit = forceExplicit || context.explicit;
      return {
        from: queryState.from,
        to: context.pos,
        filter: false,
        options,
        update: (_current, _from, _to, nextContext) => buildResult(nextContext, wasExplicit),
      };
    };

    return (context: CompletionContext) => buildResult(context, false);
  };

const variableTheme = EditorView.baseTheme({
  '.cm-vulpes-variable': {
    borderRadius: '4px',
    padding: '0 3px',
    fontWeight: '600',
  },
  '.cm-vulpes-variable-defined, .cm-vulpes-variable-defined *': {
    color: '#f59e0b !important',
  },
  '.cm-vulpes-variable-defined': {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    boxShadow: 'inset 0 0 0 1px rgba(245, 158, 11, 0.35)',
  },
  '.cm-vulpes-variable-response, .cm-vulpes-variable-response *': {
    color: '#a78bfa !important',
  },
  '.cm-vulpes-variable-response': {
    backgroundColor: 'rgba(139, 92, 246, 0.18)',
    boxShadow: 'inset 0 0 0 1px rgba(139, 92, 246, 0.35)',
  },
  '.cm-vulpes-variable-dynamic, .cm-vulpes-variable-dynamic *': {
    color: '#38bdf8 !important',
  },
  '.cm-vulpes-variable-dynamic': {
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    boxShadow: 'inset 0 0 0 1px rgba(56, 189, 248, 0.35)',
  },
  '.cm-vulpes-variable-missing, .cm-vulpes-variable-missing *': {
    color: '#f43f5e !important',
    textDecoration: 'underline wavy rgba(244, 63, 94, 0.85)',
  },
  '.cm-vulpes-variable-missing': {
    backgroundColor: 'rgba(244, 63, 94, 0.16)',
    boxShadow: 'inset 0 0 0 1px rgba(244, 63, 94, 0.35)',
  },
  '.cm-tooltip.cm-vulpes-tooltip, .cm-vulpes-tooltip': {
    padding: '8px 10px',
    borderRadius: '10px',
    backgroundColor: '#18181b',
    color: '#f4f4f5',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    boxShadow: '0 14px 30px rgba(0, 0, 0, 0.35)',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: '11px',
    maxWidth: '380px',
  },
  '.cm-vulpes-tooltip-header': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
    marginBottom: '4px',
  },
  '.cm-vulpes-tooltip-title': {
    fontWeight: '700',
    color: '#fafafa',
  },
  '.cm-vulpes-tooltip-badge': {
    padding: '1px 6px',
    borderRadius: '4px',
    fontSize: '10px',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  '.cm-vulpes-tooltip-badge-defined': {
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    color: '#6ee7b7',
  },
  '.cm-vulpes-tooltip-badge-response': {
    backgroundColor: 'rgba(139, 92, 246, 0.2)',
    color: '#c4b5fd',
  },
  '.cm-vulpes-tooltip-badge-dynamic': {
    backgroundColor: 'rgba(56, 189, 248, 0.18)',
    color: '#7dd3fc',
  },
  '.cm-vulpes-tooltip-badge-missing': {
    backgroundColor: 'rgba(244, 63, 94, 0.2)',
    color: '#fda4af',
  },
  '.cm-vulpes-tooltip-body': {
    color: '#d4d4d8',
    wordBreak: 'break-all',
  },
  '.cm-vulpes-tooltip-preview': {
    marginTop: '4px',
    color: '#34d399',
    wordBreak: 'break-all',
  },
  '.cm-vulpes-tooltip-btn': {
    marginTop: '6px',
    padding: '3px 8px',
    borderRadius: '6px',
    backgroundColor: 'rgba(139, 92, 246, 0.22)',
    color: '#ddd6fe',
    fontWeight: '600',
    cursor: 'pointer',
    border: 'none',
    width: '100%',
    textAlign: 'center',
  },
});

const JSON_COMMENT_TOKENS = { line: '//', block: { open: '/*', close: '*/' } };

const jsonCommentMatcher = new MatchDecorator({
  regexp: /^\s*\/\/.*$|\/\*.*?\*\//g,
  decoration: Decoration.mark({ class: 'cm-vulpes-json-comment' }),
});

const jsonCommentHighlighter = [
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(editorView: EditorView) {
        this.decorations = jsonCommentMatcher.createDeco(editorView);
      }
      update(viewUpdate: ViewUpdate) {
        this.decorations = jsonCommentMatcher.updateDeco(viewUpdate, this.decorations);
      }
    },
    { decorations: (pluginInstance) => pluginInstance.decorations }
  ),
  EditorView.baseTheme({
    '.cm-vulpes-json-comment, .cm-vulpes-json-comment *': { fontStyle: 'italic', opacity: '0.55' },
  }),
];

const languageExtension = (language: CodeLanguage) => {
  switch (language) {
    case 'xml':
      return xml();
    case 'json':
      return [json(), jsonLanguage.data.of({ commentTokens: JSON_COMMENT_TOKENS }), jsonCommentHighlighter];
    case 'html':
      return html();
    case 'javascript':
      return javascript();
    default:
      return [];
  }
};

const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(({
  value,
  onRun,
  onSave,
  onFind,
  onChange,
  placeholder,
  searchQuery,
  onSearchChange,
  readOnly = false,
  language = 'text',
  lineWrapping = false,
}, ref) => {
  const { theme } = useTheme();
  const scope = useVariableScope();
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  const lastValueRef = useRef(value);
  const viewRef = useRef<EditorView | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onRun, onSave, onFind, onChange, onSearchChange });
  callbacks.current = { onRun, onSave, onFind, onChange, onSearchChange };

  const editorTheme = useGeneralConfigsStore((state) => state.sqlEditorTheme);
  const moduleConfig = useGeneralConfigsStore((state) => state.modules['vulpes']);
  const customTheme = moduleConfig.theme === 'custom' ? moduleConfig.customTheme : null;
  const colors = useMemo(
    () => resolveSqlEditorColors(editorTheme, theme === 'dark', customTheme),
    [editorTheme, theme, customTheme]
  );
  const compartments = useMemo(
    () => ({
      theme: new Compartment(),
      language: new Compartment(),
      readOnly: new Compartment(),
      wrapping: new Compartment(),
    }),
    []
  );

  useEffect(() => {
    const runCommand = (command: () => void) => () => {
      command();
      return true;
    };
    const focusSearch = () => {
      if (!callbacks.current.onFind) return false;
      callbacks.current.onFind();
      return true;
    };
    const triggerVariableCompletion = (targetView: EditorView) => {
      if (targetView.state.readOnly) return false;
      startCompletion(targetView);
      return true;
    };

    const view = new EditorView({
      parent: containerRef.current as HTMLDivElement,
      state: EditorState.create({
        doc: value,
        extensions: [
          Prec.highest(
            keymap.of([
              { key: 'Mod-f', run: focusSearch },
              { key: 'Mod-Space', run: triggerVariableCompletion },
              { key: 'Mod-/', run: triggerVariableCompletion },
              { key: 'Mod-.', preventDefault: true, run: toggleComment },
              { key: 'Mod-Enter', run: runCommand(() => callbacks.current.onRun?.()) },
              { key: 'Mod-s', preventDefault: true, run: runCommand(() => callbacks.current.onSave?.()) },
            ])
          ),
          Prec.high(variableBraceInputHandler),
          basicSetup,
          editorSearch,
          variableTheme,
          createVariableHighlighter(scopeRef),
          createVariableHoverTooltip(scopeRef),
          autocompletion({
            override: [createVariableCompletionSource(scopeRef)],
            activateOnTyping: true,
            activateOnTypingDelay: 10,
            interactionDelay: 10,
          }),
          keymap.of([indentWithTab]),
          compartments.language.of(languageExtension(language)),
          compartments.readOnly.of(EditorState.readOnly.of(readOnly)),
          compartments.wrapping.of(lineWrapping ? EditorView.lineWrapping : []),
          compartments.theme.of(buildCodeEditorTheme(colors, editorTheme.fontSize)),
          placeholder ? placeholderExtension(placeholder) : [],
          EditorView.updateListener.of((update) => {
            if (searchSummaryChanged(update)) callbacks.current.onSearchChange?.(searchSummary(update.state));
          }),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged || update.transactions.some((transaction) => transaction.annotation(externalChange))) return;
            const nextValue = update.state.doc.toString();
            lastValueRef.current = nextValue;
            callbacks.current.onChange?.(nextValue);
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
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ annotations: scopeRefreshAnnotation.of(true) });
  }, [scope.variables, scope.requests, scope.responsesByItemId]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || value === lastValueRef.current) return;
    lastValueRef.current = value;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      annotations: externalChange.of(true),
    });
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || searchQuery === undefined) return;
    applySearchTerm(view, searchQuery);
    callbacks.current.onSearchChange?.(searchSummary(view.state));
  }, [searchQuery]);

  useImperativeHandle(
    ref,
    () => ({
      selectMatch: (direction: SearchDirection) => {
        if (viewRef.current) selectSearchMatch(viewRef.current, direction);
      },
    }),
    []
  );

  useEffect(() => {
    viewRef.current?.dispatch({ effects: compartments.theme.reconfigure(buildCodeEditorTheme(colors, editorTheme.fontSize)) });
  }, [colors, editorTheme.fontSize, compartments]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: compartments.language.reconfigure(languageExtension(language)) });
  }, [language, compartments]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: compartments.readOnly.reconfigure(EditorState.readOnly.of(readOnly)) });
  }, [readOnly, compartments]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: compartments.wrapping.reconfigure(lineWrapping ? EditorView.lineWrapping : []) });
  }, [lineWrapping, compartments]);

  return (
    <div ref={containerRef} className="h-full w-full overflow-hidden" />
  );
});

export default CodeEditor;
