import { tabGroupLabel, tabTooltip } from '../utils/tabTooltip';

test('tab tooltips name the group and its AI alias', () => {
  const tab = { sessionName: 'Atlas Studio', sessionSlug: 'atlas-studio' };
  expect(tabGroupLabel(tab)).toBe('Atlas Studio · @atlas-studio');
  expect(tabTooltip(tab, 'Typography', 'https://studio.example/')).toBe(
    'Typography\nAtlas Studio · @atlas-studio\nhttps://studio.example/',
  );
});

test('missing group details and optional lines are omitted', () => {
  expect(tabGroupLabel({ sessionName: 'Reading' })).toBe('Reading');
  expect(tabGroupLabel({ sessionSlug: 'reading' })).toBe('@reading');
  expect(tabTooltip({}, 'Inbox', undefined)).toBe('Inbox');
});
