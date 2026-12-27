import { defaultShortcuts, groupSlotAction, groupSlots, matchShortcut, restoreShortcuts, importShortcuts } from '../browser/shortcuts';
import { assignGroup, groupNavigation, parseAssignments } from '../utils/groupShortcuts';
import { tabGroups } from '../utils/groups';
import type { IApp } from '../types';

const group = (id: string, extra: Partial<IApp> = {}): IApp => ({
  id, name: id, sessionId: id, icon: '', url: 'about:blank', ...extra,
});

it('reserves 0 and 1, uses physical number keys and leaves plain typing and zoom alone', () => {
  for (const mac of [true, false]) {
    const mod = mac ? { meta: true } : { control: true };
    const match = (code: string) => matchShortcut({ code, key: 'ø', alt: true, ...mod }, defaultShortcuts, mac);
    expect(matchShortcut({ key: 'Dead', code: 'KeyU', alt: true }, defaultShortcuts, mac)).toBe('show-unread');
    expect(match('KeyU')).toBe('translation-options');
    expect(match('Digit0')).toBe('show-favorites');
    expect(match('Digit1')).toBe('show-quick-tabs');
    for (const slot of groupSlots) {
      const code = typeof slot === 'number' ? `Digit${slot}` : `Key${slot}`;
      expect(matchShortcut({ code, key: String(slot), ...mod, alt: true, shift: typeof slot === 'string' }, defaultShortcuts, mac))
        .toBe(groupSlotAction(slot));
    }
    expect(match('ArrowDown')).toBe('next-group');
    expect(match('ArrowUp')).toBe('previous-group');
    expect(matchShortcut({ key: '0', ...mod }, defaultShortcuts, mac)).toBe('zoom-reset');
    expect(matchShortcut({ key: '3' }, defaultShortcuts, mac)).toBeUndefined();
  }
});

it('upgrades saved shortcuts without displacing an existing custom binding', () => {
  const saved: Partial<typeof defaultShortcuts> = { ...defaultShortcuts, find: ['Mod+Alt+Digit4'] };
  delete saved['group-slot-4'];
  delete saved['show-favorites'];
  expect(restoreShortcuts(saved)['group-slot-4']).toEqual([]);
  const upgraded = importShortcuts(JSON.stringify({ format: 'kudiumbrowser-shortcuts', version: 1, bindings: saved }));
  expect(upgraded.find).toEqual(saved.find);
  expect(upgraded['show-favorites']).toEqual(['Mod+Alt+Digit0']);
});

it('numbers current-space groups in sidebar order, including nested collections and overflow', () => {
  const groups = tabGroups([
    group('bottom', { pinned: false }), group('b', { folderId: 'folderB' }),
    group('top'), group('a', { folderId: 'folderA' }), group('top'),
    group('quick:default'), group('favorite', { favorite:true }), group('archive', { archived:true }),
    group('other', { spaceId:'work' }),
  ], 'default');
  const nav = groupNavigation(groups, [{id:'folderA'}, {id:'folderB'}], true, {});
  expect([...nav.byGroup]).toEqual([['top',2],['a',3],['b',4],['bottom',5]]);
  const overflow = Array.from({length:11}, (_, i) => group(String(i)));
  const result = groupNavigation(overflow, [], false, { 2:'10' });
  expect(result.slots.get(2)?.id).toBe('10');
  expect(result.slots.size).toBe(11);
  expect(result.slots.get('A')?.id).toBe('7');
  expect(result.slots.get('C')?.id).toBe('9');
  expect(parseAssignments('{"A":"mail","Q":"reserved"}')).toEqual({ A:'mail' });
  expect(result.ordered).toHaveLength(11);
});

it('keeps overflow groups in the navigation order and skips reserved letters', () => {
  const groups = Array.from({length: 35}, (_, i) => group(String(i)));
  const nav = groupNavigation(groups, [], false, {});
  expect(nav.ordered).toEqual(groups);
  expect(nav.slots.size).toBe(31);
  expect(nav.slots.get('Z')).toBe(groups[30]);
  for (const letter of ['P', 'Q', 'T']) expect(groupSlots).not.toContain(letter);
  const saved = { ...defaultShortcuts, find: ['Mod+Alt+Shift+KeyA'] };
  delete (saved as Partial<typeof defaultShortcuts>)['group-slot-A'];
  const restored = restoreShortcuts(saved);
  expect(restored.find).toEqual(saved.find);
  expect(restored['group-slot-A']).toEqual([]);
});

it('pins one number per group and reverts to automatic ordering when released', () => {
  const tabs = [group('a'),group('b')];
  const pinned = assignGroup({2:'b', 8:'a'}, 'a', 2);
  expect(pinned).toEqual({2:'a'});
  expect(groupNavigation([...tabs].reverse(), [], false, pinned).slots.get(2)?.id).toBe('a');
  expect(groupNavigation([...tabs].reverse(), [], false, assignGroup(pinned, 'a')).slots.get(2)?.id).toBe('b');
  expect(parseAssignments('{"0":"a","2":"b","3":"b","8":false}')).toEqual({2:'b'});
  expect(parseAssignments('{')).toEqual({});
});
