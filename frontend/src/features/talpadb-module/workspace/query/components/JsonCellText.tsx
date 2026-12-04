import React, { useMemo } from 'react';
import { tokenizeJson, type JsonTokenKind } from '../../../functions/JsonHighlight';

const TOKEN_CLASSES: Record<JsonTokenKind, string> = {
  plain: '',
  key: 'text-sky-700 dark:text-sky-300',
  null: 'text-violet-600 dark:text-violet-300',
  string: 'text-emerald-700 dark:text-emerald-300',
  number: 'text-amber-700 dark:text-amber-300',
  boolean: 'text-violet-600 dark:text-violet-300',
  punctuation: 'text-gray-400 dark:text-zinc-500',
};

const JsonCellText: React.FC<{ text: string }> = ({ text }) => {
  const tokens = useMemo(() => tokenizeJson(text), [text]);
  return (
    <>
      {tokens.map((token, tokenIndex) => (
        <span key={tokenIndex} className={TOKEN_CLASSES[token.kind]}>
          {token.text}
        </span>
      ))}
    </>
  );
};

export default JsonCellText;
