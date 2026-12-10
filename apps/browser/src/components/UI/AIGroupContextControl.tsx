import { useId } from 'react';
import {
  AI_GROUP_CONTEXT_POLICIES,
  type AIGroupContextPolicy,
} from '../../browser/aiGroupContextPolicy';

export function AIGroupContextControl({
  value,
  disabled,
  onChange,
  className = 'ai-model-setting-row',
}: {
  value: AIGroupContextPolicy;
  disabled?: boolean;
  onChange: (value: AIGroupContextPolicy) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      className={`${className} ai-group-context-control`}
      title="Controls AI changing its group context. Session approval covers one chat or external AI connection and resets when that session ends or the browser restarts."
    >
      <label htmlFor={id}>Group context</label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) =>
          onChange(event.target.value as AIGroupContextPolicy)
        }
      >
        {AI_GROUP_CONTEXT_POLICIES.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </div>
  );
}
