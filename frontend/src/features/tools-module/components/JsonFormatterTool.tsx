import { json } from '@codemirror/lang-json';
import { useToolsStore } from '../ToolsStore';
import React, { useDeferredValue, useMemo } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import SegmentedControl, { SegmentOption } from './SegmentedControl';
import ToggleSwitch from '../../shared/components/forms/ToggleSwitch';
import FormatterWorkspace, { FormatterStatus } from './FormatterWorkspace';
import { JsonIndentStyle, JsonOutputMode, byteSize, formatByteSize, parseJson, serializeJson } from '../functions/JsonTools';

const jsonLanguage = json();

const JsonFormatterTool: React.FC = () => {
  const { dictionary, formatMessage } = useTranslation();
  const formatter = useToolsStore(state => state.jsonFormatter);
  const updateFormatter = useToolsStore(state => state.updateJsonFormatter);
  const deferredInput = useDeferredValue(formatter.input);
  const commonTexts = dictionary.tools.common;
  const jsonTexts = dictionary.tools.json;

  const parseResult = useMemo(() => (deferredInput.trim() ? parseJson(deferredInput) : null), [deferredInput]);

  const output = useMemo(() => {
    if (!parseResult?.valid) return '';
    return serializeJson(parseResult.root, { mode: formatter.mode, indent: formatter.indent, sortKeys: formatter.sortKeys });
  }, [parseResult, formatter.mode, formatter.indent, formatter.sortKeys]);

  const status = useMemo<FormatterStatus>(() => {
    if (!parseResult) return { kind: 'empty' };
    if (!parseResult.valid) {
      const { error } = parseResult;
      return { kind: 'invalid', line: error.line, column: error.column, offset: error.offset, message: jsonTexts.errors[error.code] };
    }
    const summary = formatMessage(jsonTexts.stats, {
      depth: parseResult.stats.depth,
      values: parseResult.stats.values,
      size: formatByteSize(byteSize(output)),
    });
    return { kind: 'valid', summary };
  }, [parseResult, output, jsonTexts, formatMessage]);

  const modeOptions: SegmentOption<JsonOutputMode>[] = [
    { value: 'format', label: jsonTexts.format },
    { value: 'minify', label: jsonTexts.minify },
  ];

  const indentOptions: SegmentOption<JsonIndentStyle>[] = [
    { value: '2', label: commonTexts.indentOptions.two },
    { value: '4', label: commonTexts.indentOptions.four },
    { value: 'tab', label: commonTexts.indentOptions.tab },
  ];

  const toolbar = (
    <>
      <SegmentedControl
        options={modeOptions}
        value={formatter.mode}
        label={jsonTexts.format}
        onChange={mode => updateFormatter({ mode })}
      />
      <SegmentedControl
        options={indentOptions}
        value={formatter.indent}
        label={commonTexts.indent}
        disabled={formatter.mode === 'minify'}
        onChange={indent => updateFormatter({ indent })}
      />
      <label className="inline-flex items-center gap-2.5 text-sm font-medium text-gray-700 dark:text-zinc-300">
        <ToggleSwitch
          label={jsonTexts.sortKeys}
          checked={formatter.sortKeys}
          onChange={sortKeys => updateFormatter({ sortKeys })}
        />
        {jsonTexts.sortKeys}
      </label>
    </>
  );

  return (
    <FormatterWorkspace
      output={output}
      status={status}
      toolbar={toolbar}
      languageName="JSON"
      language={jsonLanguage}
      input={formatter.input}
      onInputChange={input => updateFormatter({ input })}
    />
  );
};

export default JsonFormatterTool;
