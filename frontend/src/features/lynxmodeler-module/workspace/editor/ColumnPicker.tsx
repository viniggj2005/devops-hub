import React from 'react';

interface ColumnPickerProps {
  columns: string[];
  selected: string[];
  emptyText?: string;
  onChange: (columns: string[]) => void;
}

const ColumnPicker: React.FC<ColumnPickerProps> = ({ columns, selected, emptyText, onChange }) => {
  const missing = selected.filter((name) => !columns.includes(name));
  const toggle = (name: string) =>
    onChange(
      selected.includes(name)
        ? selected.filter((candidate) => candidate !== name)
        : [...selected, name]
    );

  if (!columns.length && !missing.length)
    return <p className="text-[11px] text-gray-400">{emptyText}</p>;

  return (
    <div className="flex flex-wrap gap-1">
      {[...columns, ...missing].map((name) => {
        const order = selected.indexOf(name);
        const active = order >= 0;
        const absent = missing.includes(name);
        return (
          <button
            key={name}
            type="button"
            onClick={() => toggle(name)}
            className={`h-6 flex items-center gap-1 px-2 rounded-md font-mono text-[11px] transition-colors ${
              absent
                ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 line-through'
                : active
                  ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-500/30'
                  : 'bg-gray-100 dark:bg-white/5 text-gray-500 dark:text-zinc-400 hover:text-gray-800 dark:hover:text-zinc-200'
            }`}
          >
            {active && selected.length > 1 && (
              <span className="text-[9px] font-bold opacity-70">{order + 1}</span>
            )}
            {name}
          </button>
        );
      })}
    </div>
  );
};

export default ColumnPicker;
