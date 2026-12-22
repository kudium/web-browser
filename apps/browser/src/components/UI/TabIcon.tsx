import { useState } from 'react';
import { Button } from '@radix-ui/themes';
import type { IApp } from '../../types';
import { AppIcon } from './AppIcon/AppIcon';
import { TabActivityRing, type TabActivity } from './TabActivityRing';
import { IconPicker } from './IconPicker';

export type TabAppearance = Pick<
  IApp,
  'customIconEmoji' | 'customIconImage' | 'focusColor'
>;
export function TabIcon({
  tab,
  activity,
}: {
  activity?: TabActivity;
  tab: Pick<IApp, 'icon' | 'name' | 'customIconEmoji' | 'customIconImage'> & Partial<Pick<IApp, 'url'>>;
}) {
  // Keep only a departing Aurora mounted for the short opacity transition.
  // A new activity always takes precedence, including a request for attention.
  const [aurora, setAurora] = useState(activity === 'ai');
  if (activity && aurora !== (activity === 'ai')) setAurora(activity === 'ai');
  const ring = activity || aurora ? (
    <TabActivityRing activity={activity ?? 'ai'} onExit={activity ? undefined : () => setAurora(false)} />
  ) : null;
  return tab.customIconEmoji ? (
    <span className="app-icon session-symbol" aria-hidden={activity ? undefined : true}>
      {ring}
      {tab.customIconEmoji}
    </span>
  ) : (
    <AppIcon icon={tab.customIconImage || tab.icon} title={tab.name} url={tab.url}>{ring}</AppIcon>
  );
}
export function TabIconPicker({
  tab,
  onChange,
}: {
  tab: Pick<IApp, 'name' | 'icon'> & TabAppearance;
  onChange: (patch: TabAppearance) => void;
}) {
  return (
    <IconPicker
      label={`Choose tab icon: ${tab.name}`}
      emoji={tab.customIconEmoji || ''}
      image={tab.customIconImage || ''}
      preview={<TabIcon tab={tab} />}
      focusColor={tab.focusColor}
      onFocusColorChange={(color) => onChange({ focusColor: color })}
      onChange={(icon) =>
        onChange({
          customIconEmoji: icon.emoji || undefined,
          customIconImage: icon.image || undefined,
        })
      }
      renderDefaultChoice={(close) => (
        <Button
          type="button"
          variant="soft"
          color="gray"
          onClick={() => {
            onChange({
              customIconEmoji: undefined,
              customIconImage: undefined,
            });
            close();
          }}
        >
          Use website icon
        </Button>
      )}
    />
  );
}
