import { Select, TextField } from '@radix-ui/themes';
import type { BrowserPreferences } from '../../browser/preferences';
import { QUICK_TAB_MAX_CLOSE_MINUTES } from '../../utils/quickTabs';

const maxHours = QUICK_TAB_MAX_CLOSE_MINUTES / 60;
/** Close quick tabs after a preset, a custom number of hours, or never. */
export function QuickTabCloseSetting({
  preferences,
  disabled,
  onChange,
  onInvalid,
}: {
  preferences: Pick<BrowserPreferences, 'quickTabsClose' | 'quickTabsCloseAfterMinutes'>;
  disabled: boolean;
  onChange: (patch: Partial<BrowserPreferences>) => void;
  onInvalid: (message: string) => void;
}) {
  const choice = preferences.quickTabsClose || '12h';
  const hours = Math.max(1, Math.round((preferences.quickTabsCloseAfterMinutes || 720) / 60));
  return (
    <div className="auto-collapse-group-controls">
      <Select.Root
        value={choice}
        disabled={disabled}
        onValueChange={(next) => {
          if (next !== choice) onChange({ quickTabsClose: next as BrowserPreferences['quickTabsClose'] });
        }}
      >
        <Select.Trigger aria-label="Close quick tabs" />
        <Select.Content>
          <Select.Item value="1h">After 1 hour unused</Select.Item>
          <Select.Item value="12h">After 12 hours unused</Select.Item>
          <Select.Item value="1d">After 1 day unused</Select.Item>
          <Select.Item value="1w">After 1 week unused</Select.Item>
          <Select.Item value="custom">Custom</Select.Item>
          <Select.Item value="never">Never</Select.Item>
        </Select.Content>
      </Select.Root>
      {choice === 'custom' && (
        <>
          <TextField.Root
            key={hours}
            className="auto-collapse-group-minutes"
            type="number"
            min={1}
            max={maxHours}
            step={1}
            defaultValue={hours}
            disabled={disabled}
            aria-label="Hours unused before a quick tab closes"
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            onBlur={(event) => {
              const next = Number(event.currentTarget.value);
              if (!Number.isInteger(next) || next < 1 || next > maxHours) {
                event.currentTarget.value = String(hours);
                onInvalid(`Enter a whole number from 1 to ${maxHours} hours.`);
              } else if (next !== hours) onChange({ quickTabsCloseAfterMinutes: next * 60 });
            }}
          />
          <span className="auto-collapse-group-unit">hours</span>
        </>
      )}
    </div>
  );
}
