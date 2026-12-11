import { Switch } from '@radix-ui/themes';
import { useId, useState } from 'react';
import { AIGroupContextControl } from './AIGroupContextControl';
import { AI_GROUP_CONTEXT_DEFAULT, type AIGroupContextPolicy } from '../../browser/aiGroupContextPolicy';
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
  richResponses = true,
  onRichResponsesChange,
  contextWindow = 0,
  onContextWindowChange,
  contextWindowLimit,
  groupContextPolicy = AI_GROUP_CONTEXT_DEFAULT,
  onGroupContextPolicyChange,
}: {
  options: ThinkingOption[];
  value: string;
  disabled: boolean;
  onChange: (nextValue: string) => Promise<void>;
  richResponses?: boolean;
  onRichResponsesChange?: (enabled: boolean) => Promise<void>;
  contextWindow?: AIContextWindow;
  contextWindowLimit?: number;
  onContextWindowChange?: (size: AIContextWindow) => Promise<void>;
  groupContextPolicy?: AIGroupContextPolicy;
  onGroupContextPolicyChange?: (policy: AIGroupContextPolicy) => Promise<void>;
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
          title={contextWindowLimit === 4096
            ? "Apple uses its fixed 4K window. Context is managed automatically."
            : "Auto uses a 32K request budget without overriding the model’s native window. History is managed automatically. Manual sizes also configure Ollama’s window. Token sizes are estimated; provider limits still apply."}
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
            {AI_CONTEXT_WINDOWS.filter(size => !contextWindowLimit || size <= contextWindowLimit).map((size) => (
              <option key={size} value={size}>
                {size ? `${size / 1024}K` : 'Auto'}
              </option>
            ))}
          </select>
        </div>
      )}
      {onRichResponsesChange && (
        <div className="ai-model-setting-row" title="Interactive comparisons, details and reply choices. Loads extra model instructions only when needed; turn off for Markdown-only replies.">
          <label htmlFor={`${id}-rich`}>Rich responses</label>
          <Switch id={`${id}-rich`} size="1" aria-label="Rich responses" checked={richResponses} disabled={busy}
            onCheckedChange={enabled => { void save(() => onRichResponsesChange(enabled)); }} />
        </div>
      )}
      {onGroupContextPolicyChange && <AIGroupContextControl value={groupContextPolicy} disabled={busy}
        onChange={policy => { void save(() => onGroupContextPolicyChange(policy)); }} />}
    </section>
  );
}
