import { useState } from 'react';
import { Check, Circle } from 'lucide-react';

/** One shared reply selector. Selecting prepares a draft, never submits work. */
export function AIReplyChoices({
  options,
  disabled = false,
  onChoose,
}: {
  options: string[];
  disabled?: boolean;
  onChoose?: (answer: string, previous?: string) => void;
}) {
  const [selected, setSelected] = useState<string>();
  return (
    <div className="ai-reply-choices" aria-label="Suggested replies">
      {options.map((option, index) => (
        <button
          key={`${index}:${option}`}
          type="button"
          aria-pressed={selected === option}
          disabled={disabled || !onChoose}
          onClick={() => {
            onChoose?.(option, selected);
            setSelected(option);
          }}
        >
          {selected === option ? (
            <Check size={15} aria-hidden="true" />
          ) : (
            <Circle size={15} aria-hidden="true" />
          )}
          <span>{option}</span>
        </button>
      ))}
    </div>
  );
}
