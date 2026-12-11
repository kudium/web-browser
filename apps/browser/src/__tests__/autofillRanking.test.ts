import { runInNewContext } from 'vm';
import { compareAutofillPriority, compareScopedAutofill } from '../browser/autofillPriority';

it('uses the same priority for scoped summaries and isolated dropdown records', () => {
  const origin = 'https://example.com';
  const scope = 'group:current';
  const items = [
    { id: 'profile', origin: '', scope: undefined },
    { id: 'group-profile', origin: '', scope },
    { id: 'related', origin: 'https://login.example.com', scope },
    { id: 'foreign', origin, scope: 'group:other' },
    { id: 'current', origin, scope },
    { id: 'selected', origin, scope },
  ];
  const context = { origin, scope, selectedId: 'selected', related: (url: string) => url === 'https://login.example.com' };
  const summaries = items.slice().sort((a, b) => compareScopedAutofill(a, b, context));
  const dropdown = items.map(item => ({
    id: item.id,
    website: item.origin === origin,
    related: context.related(item.origin),
    currentGroup: item.scope === scope,
    selected: item.id === context.selectedId,
    browserData: !item.scope,
  })).sort(compareAutofillPriority);
  const expected = ['selected', 'current', 'foreign', 'related', 'group-profile', 'profile'];
  expect(summaries.map(item => item.id)).toEqual(expected);
  expect(dropdown.map(item => item.id)).toEqual(expected);
});

it('keeps equivalent choices stable and does not infer URL matches without a target', () => {
  const first = { id: 'first', origin: 'https://example.com', scope: 'group:other' };
  const second = { ...first, id: 'second' };
  expect(compareScopedAutofill(first, second, {})).toBe(0);
  expect(compareScopedAutofill(first, { id: 'profile', origin: '' }, {})).toBeGreaterThan(0);
});

it('runs the shared comparator without module dependencies in the isolated preload', () => {
  const compare = runInNewContext(`(${compareAutofillPriority.toString()})`);
  expect(compare({ currentGroup: true }, { website: true })).toBeGreaterThan(0);
  expect(compare({ website: true, currentGroup: true }, { website: true })).toBeLessThan(0);
});
