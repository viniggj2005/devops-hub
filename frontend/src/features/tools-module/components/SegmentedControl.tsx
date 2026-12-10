export interface SegmentOption<Value extends string> {
  value: Value;
  label: string;
}

interface SegmentedControlProps<Value extends string> {
  value: Value;
  label: string;
  disabled?: boolean;
  options: SegmentOption<Value>[];
  onChange: (value: Value) => void;
}

const SegmentedControl = <Value extends string>({ value, label, options, disabled, onChange }: SegmentedControlProps<Value>) => (
  <div role="radiogroup" aria-label={label} className={`inline-flex rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/60 p-1 ${disabled ? 'opacity-50' : ''}`}>
    {options.map(option => {
      const isSelected = option.value === value;
      return (
        <button
          type="button"
          role="radio"
          key={option.value}
          disabled={disabled}
          aria-checked={isSelected}
          onClick={() => onChange(option.value)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed ${isSelected
            ? 'bg-blue-600 text-white shadow-sm'
            : 'text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-white/5'}`}
        >
          {option.label}
        </button>
      );
    })}
  </div>
);

export default SegmentedControl;
