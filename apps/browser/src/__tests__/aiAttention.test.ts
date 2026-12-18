import { defaultShortcuts, shortcutActions } from '../browser/shortcuts';
import { updateAIActivities } from '../browser/aiActivities';

it('offers a shortcut to the tab where AI needs you, without clashing', () => {
  expect(defaultShortcuts['ai-attention-tab']).toEqual(['Mod+Alt+KeyJ']);
  const keys = shortcutActions.flatMap((action) => action.keys as readonly string[]);
  expect(keys.filter((key) => key === 'Mod+Alt+KeyJ')).toHaveLength(1);
});

it('keeps attention events out of AI activity tracking', () => {
  const previous = {};
  expect(updateAIActivities(previous, { type: 'attention', text: '', tabId: 't1' })).toBe(previous);
});
