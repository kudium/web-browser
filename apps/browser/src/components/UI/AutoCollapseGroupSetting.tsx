import { useState } from 'react';
import { Select, TextField } from '@radix-ui/themes';
import type { BrowserPreferences } from '../../browser/preferences';

const presets = [15, 30, 60, 120];
export function AutoCollapseGroupSetting({
  preferences,
  disabled,
  onChange,
  onInvalid,
}: {
  preferences: Pick<
    BrowserPreferences,
    'autoCollapseGroups' | 'autoCollapseGroupsAfterMinutes'
  >;
  disabled: boolean;
  onChange: (patch: Partial<BrowserPreferences>) => void;
  onInvalid: (message: string) => void;
}) {
  const [custom, setCustom] = useState(false);
  const minutes = preferences.autoCollapseGroupsAfterMinutes || 60;
  const mode = preferences.autoCollapseGroups || 'after-inactivity';
  const value =
    mode !== 'after-inactivity'
      ? mode
      : custom || !presets.includes(minutes)
        ? 'custom'
        : String(minutes);
  return (
    <div className="auto-collapse-group-controls">
      <Select.Root
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          setCustom(next === 'custom');
          if (next === 'custom') {
            if (mode !== 'after-inactivity')
              onChange({ autoCollapseGroups: 'after-inactivity' });
          } else if (next === 'never' || next === 'end-of-day')
            onChange({ autoCollapseGroups: next });
          else if (mode !== 'after-inactivity' || minutes !== Number(next))
            onChange({
              autoCollapseGroups: 'after-inactivity',
              autoCollapseGroupsAfterMinutes: Number(next),
            });
        }}
      >
        <Select.Trigger aria-label="Auto-collapse inactive groups" />
        <Select.Content>
          <Select.Item value="15">15 minutes</Select.Item>
          <Select.Item value="30">30 minutes</Select.Item>
          <Select.Item value="60">1 hour</Select.Item>
          <Select.Item value="120">2 hours</Select.Item>
          <Select.Item value="custom">Custom</Select.Item>
          <Select.Item value="end-of-day">End of day</Select.Item>
          <Select.Item value="never">Never</Select.Item>
        </Select.Content>
      </Select.Root>
      {value === 'custom' && (
        <>
          <TextField.Root
            key={minutes}
            className="auto-collapse-group-minutes"
            type="number"
            min={1}
            max={10080}
            step={1}
            defaultValue={minutes}
            disabled={disabled}
            aria-label="Inactive group duration in minutes"
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            onBlur={(event) => {
              const duration = Number(event.currentTarget.value);
              if (
                !Number.isInteger(duration) ||
                duration < 1 ||
                duration > 10080
              ) {
                event.currentTarget.value = String(minutes);
                onInvalid('Enter a whole number from 1 to 10,080 minutes.');
              } else if (duration !== minutes)
                onChange({ autoCollapseGroupsAfterMinutes: duration });
            }}
          />
          <span className="auto-collapse-group-unit">minutes</span>
        </>
      )}
    </div>
  );
}
