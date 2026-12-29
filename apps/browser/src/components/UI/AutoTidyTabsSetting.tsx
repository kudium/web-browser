import { useId } from 'react';
import { Switch, Text } from '@radix-ui/themes';
import { PreferenceHint } from './PreferenceHint';

export function AutoTidyTabsSetting({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="space-settings-toggle-row">
      <div className="space-settings-toggle-label">
        <Text as="label" htmlFor={id}>
          Auto tidy tabs
        </Text>
        <PreferenceHint label="Auto tidy tabs">
          When you leave a group, nest tabs from the same site. Tabs you move
          to the main list stay there.
          Requires “Nest opened links” in Appearance.
        </PreferenceHint>
      </div>
      <Switch id={id} size="1" checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
