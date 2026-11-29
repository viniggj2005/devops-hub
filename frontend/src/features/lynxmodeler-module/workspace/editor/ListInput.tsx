import React, { useEffect, useState } from 'react';
import { compactInput } from '../../components/FormStyles';

interface ListInputProps {
  values: string[];
  placeholder?: string;
  onChange: (values: string[]) => void;
}

const parseList = (text: string) =>
  text
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

const ListInput: React.FC<ListInputProps> = ({ values, placeholder, onChange }) => {
  const joined = values.join(', ');
  const [draft, setDraft] = useState(joined);

  useEffect(() => setDraft(joined), [joined]);

  const commit = () => {
    const parsed = parseList(draft);
    if (parsed.join(', ') !== joined) onChange(parsed);
    else setDraft(joined);
  };

  return (
    <input
      value={draft}
      onBlur={commit}
      placeholder={placeholder}
      className={`${compactInput} font-mono`}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => event.key === 'Enter' && commit()}
    />
  );
};

export default ListInput;
