import { Switch } from '@radix-ui/themes';
import { useId, useState } from 'react';
import {
  AI_CONTEXT_WINDOWS,
  type AIContextWindow,
} from '../../browser/aiContextWindow';

type ThinkingOption = { id: string; name: string; detail?: string };

export function AIThinkingSlider({
  options,
  value,
  disabled,
  onChange,
  contextManagement,
  onContextManagementChange,
  contextWindow = 0,
  onContextWindowChange,
}: {
  options: ThinkingOption[];
  value: string;
  disabled: boolean;
  onChange: (nextValue: string) => Promise<void>;
  contextManagement: boolean;
  onContextManagementChange: (enabled: boolean) => Promise<void>;
  contextWindow?: AIContextWindow;
  onContextWindowChange?: (size: AIContextWindow) => Promise<void>;
}) {
  const id = useId();
  const [saving, setSaving] = useState(false);
  const save = async (action: () => Promise<void>) => {
    setSaving(true);
    try {
      await action();
    } finally {
      setSaving(false);
    }
  };
  const busy = disabled || saving;
  return (
    <section
      className="ai-model-thinking ai-model-settings"
      aria-label="Model settings"
    >
      {options.length > 1 && (
        <div className="ai-model-setting-row">
          <label htmlFor={`${id}-thinking`}>Thinking</label>
          <select
            id={`${id}-thinking`}
            value={value}
            disabled={busy}
            title={options.find((option) => option.id === value)?.detail}
            onChange={(event) => {
              const next = event.target.value;
              void save(() => onChange(next));
            }}
          >
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name.replace('Thinking: ', '')}
              </option>
            ))}
          </select>
        </div>
      )}
      {onContextWindowChange && (
        <div
          className="ai-model-setting-row"
          title="Smaller windows use less memory and retain less history."
        >
          <label htmlFor={`${id}-window`}>Context window</label>
          <select
            id={`${id}-window`}
            value={contextWindow}
            disabled={busy}
            onChange={(event) => {
              const size = Number(event.target.value) as AIContextWindow;
              void save(() => onContextWindowChange(size));
            }}
          >
            {AI_CONTEXT_WINDOWS.map((size) => (
              <option key={size} value={size}>
                {size ? `${size / 1024}K` : 'Model default'}
              </option>
            ))}
          </select>
        </div>
      )}
      <div
        className="ai-model-setting-row"
        title="Trim older history and keep relevant tools. Completed actions stay recorded."
      >
        <label htmlFor={`${id}-manage`}>Manage context</label>
        <Switch
          id={`${id}-manage`}
          size="1"
          aria-label="Manage context"
          checked={contextManagement}
          disabled={busy}
          onCheckedChange={(enabled) => {
            void save(() => onContextManagementChange(enabled));
          }}
        />
      </div>
    </section>
  );
}
