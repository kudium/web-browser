import { AI_PROVIDERS } from '../../browser/aiProviders';

export function AIProviderSelect({
  id,
  value,
  disabled = false,
  label = 'AI provider',
  options = AI_PROVIDERS,
  onChange,
}: {
  id: string;
  value: string;
  disabled?: boolean;
  label?: string;
  options?: ReadonlyArray<{ id: string; label: string; disabled?: boolean }>;
  onChange: (id: string) => void;
}) {
  return (
    <select
      id={id}
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map((option) => (
        <option key={option.id} value={option.id} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
