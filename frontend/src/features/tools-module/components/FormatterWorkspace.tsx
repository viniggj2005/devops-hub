import { Extension } from '@codemirror/state';
import React, { useMemo, useRef } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { copyToClipboard } from '../../shared/functions/clipboard';
import ToolCodeEditor, { EditorErrorMark, ToolCodeEditorHandle } from './ToolCodeEditor';
import { Copy, Eraser, CircleAlert, LocateFixed, CornerDownLeft, CircleCheckBig } from 'lucide-react';
import { toolActionButtonClass, toolPanelHeaderClass, toolPanelTitleClass, toolStatusContainerClasses } from './ToolStyles';

export type FormatterStatus =
  | { kind: 'empty' }
  | { kind: 'valid'; summary: string }
  | { kind: 'invalid'; line: number; column: number; offset: number; message: string };

interface FormatterWorkspaceProps {
  input: string;
  output: string;
  languageName: string;
  language: Extension;
  status: FormatterStatus;
  toolbar: React.ReactNode;
  onInputChange: (input: string) => void;
}

const FormatterWorkspace: React.FC<FormatterWorkspaceProps> = ({
  input,
  output,
  status,
  toolbar,
  language,
  languageName,
  onInputChange,
}) => {
  const { dictionary, formatMessage } = useTranslation();
  const inputEditorRef = useRef<ToolCodeEditorHandle>(null);
  const commonTexts = dictionary.tools.common;
  const languageParams = { language: languageName };

  const errorMark = useMemo<EditorErrorMark | null>(
    () => (status.kind === 'invalid' ? { offset: status.offset, message: status.message } : null),
    [status],
  );

  const renderStatus = () => {
    if (status.kind === 'empty') {
      return <span className="text-gray-500 dark:text-zinc-400">{formatMessage(commonTexts.emptyState, languageParams)}</span>;
    }

    if (status.kind === 'valid') {
      return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
            <CircleCheckBig className="w-4 h-4" />
            {formatMessage(commonTexts.valid, languageParams)}
          </span>
          <span className="font-mono text-xs text-gray-500 dark:text-zinc-400">{status.summary}</span>
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5 font-semibold text-red-600 dark:text-red-400">
          <CircleAlert className="w-4 h-4" />
          {formatMessage(commonTexts.invalidAt, { ...languageParams, line: status.line, column: status.column })}
        </span>
        <span className="text-gray-600 dark:text-zinc-300">{status.message}</span>
        <button type="button" className={toolActionButtonClass} onClick={() => inputEditorRef.current?.focusOffset(status.offset)}>
          <LocateFixed className="w-3.5 h-3.5" />
          {commonTexts.goToError}
        </button>
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">{toolbar}</div>

      <div className="flex-1 min-h-[420px] grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="min-h-0 flex flex-col gap-2">
          <div className={toolPanelHeaderClass}>
            <h3 className={toolPanelTitleClass}>{commonTexts.input}</h3>
            <button type="button" className={toolActionButtonClass} disabled={!input} onClick={() => onInputChange('')}>
              <Eraser className="w-3.5 h-3.5" />
              {commonTexts.clear}
            </button>
          </div>
          <ToolCodeEditor
            value={input}
            ref={inputEditorRef}
            language={language}
            errorMark={errorMark}
            onChange={onInputChange}
            className="flex-1 min-h-[200px]"
            placeholder={formatMessage(commonTexts.placeholder, languageParams)}
          />
        </section>

        <section className="min-h-0 flex flex-col gap-2">
          <div className={toolPanelHeaderClass}>
            <h3 className={toolPanelTitleClass}>{commonTexts.output}</h3>
            <div className="flex items-center gap-1">
              <button type="button" className={toolActionButtonClass} disabled={!output} onClick={() => onInputChange(output)}>
                <CornerDownLeft className="w-3.5 h-3.5" />
                {commonTexts.applyToInput}
              </button>
              <button type="button" className={toolActionButtonClass} disabled={!output} onClick={() => copyToClipboard(output)}>
                <Copy className="w-3.5 h-3.5" />
                {commonTexts.copyOutput}
              </button>
            </div>
          </div>
          <ToolCodeEditor readOnly value={output} language={language} className="flex-1 min-h-[200px]" />
        </section>
      </div>

      <div aria-live="polite" className={`rounded-xl border px-4 py-2.5 text-sm ${toolStatusContainerClasses[status.kind]}`}>
        {renderStatus()}
      </div>
    </div>
  );
};

export default FormatterWorkspace;
