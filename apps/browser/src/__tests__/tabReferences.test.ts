import { parseTabReference, parseCollectionReference, collectionDeepLink, resolveTabReference, tabDeepLink } from '../browser/tabReferences';
import { aiGroupId, promptAIReferences, resolveAIReference } from '../browser/aiGroups';
import { resolveAddress } from '../utils/navigation';
import type { IApp } from '../types';
const tab: IApp = { id: 'page:one', sessionId: 'work', spaceId: 'personal', name: 'Mail', url: 'https://example.org/?token=private', icon: '' };
it('round-trips collection identities independently of display names and page URLs', () => {
  const link = collectionDeepLink('studio:one/é', 'space:personal');
  expect(parseCollectionReference(link)).toEqual({ collection: 'studio:one/é', space: 'space:personal' });
  expect(parseTabReference(link)).toBeUndefined();
  expect(parseCollectionReference('kudium://collection/studio')).toEqual({ collection: 'studio', space: 'default' });
  expect(promptAIReferences(`Review [Studio](${link}). Ignore \`${link}\`.`)).toEqual([link]);
});
it('rejects malformed and executable collection references', () => {
  for (const link of ['https://collection/studio', 'kudium://user@collection/studio', 'kudium://collection:99/studio', 'kudium://collection/studio#run', 'kudium://collection/studio?command=delete', 'kudium://collection/studio?space=one&space=two', 'kudium://collection/%ZZ', 'kudium://collection/%0a', 'kudium://collection/studio?space=%FF', 'kudium://collection/one/two', 'kudium://collection/one\ntwo', 'kudium://collection/'])
    expect(parseCollectionReference(link)).toBeUndefined();
  expect(() => collectionDeepLink('')).toThrow();
});
it('round-trips opaque identifiers without copying page URLs and survives display-name changes', () => {
  const link = tabDeepLink(tab);
  expect(link).toBe('kudium://tab/page%3Aone?group=work&space=personal');
  expect(parseTabReference(link)).toEqual({ tab: tab.id, group: 'work', space: 'personal' });
  expect(link).not.toContain('private');
  expect(resolveTabReference(link, [{ ...tab, name: 'Renamed', sessionName: 'Renamed group' }])?.id).toBe(tab.id);
  expect(resolveAddress(link)).toBe(link);
  expect(parseTabReference(tabDeepLink(tab, true))).toEqual({ group: 'work', space: 'personal' });
});
it('never substitutes a moved, archived, missing, wrong-space or same-URL tab', () => {
  const link = tabDeepLink(tab);
  for (const changed of [{ ...tab, sessionId: 'other' }, { ...tab, archived: true }, { ...tab, spaceId: 'other' }, { ...tab, id: 'other' }])
    expect(resolveTabReference(link, [changed])).toBeUndefined();
});
it('rejects executable routes, credentials, fragments, duplicate or unknown fields, malformed escapes and controls', () => {
  for (const link of ['kudium://tab/one?group=work&command=delete', 'kudium://user@tab/one?group=work', 'kudium://tab:99/one?group=work', 'kudium://tab/one?group=work#run', 'kudium://tab/one?group=work&group=other', 'kudium://tab/%ZZ?group=work', 'kudium://tab/%0a?group=work', 'kudium://tab/one/two?group=work', 'kudium://group/work?group=other']) {
    expect(parseTabReference(link)).toBeUndefined();
    expect(() => resolveAddress(link)).toThrow();
  }
});
it('resolves links for AI only within scope and recognizes prompt links outside code', () => {
  const link = tabDeepLink(tab);
  expect(resolveAIReference([tab], link, aiGroupId(tab))).toMatchObject({ tabId: tab.id, groupId: aiGroupId(tab), deepLink: link });
  expect(() => resolveAIReference([tab, { ...tab, id: 'other', sessionId: 'other' }], link, JSON.stringify(['other','personal']))).toThrow('outside AI scope');
  expect(promptAIReferences(`Work on [Mail](${link}) and @work. Ignore \`${link}\` examples.`)).toEqual([link, 'work']);
});
it('rejects malformed query escapes and raw whitespace rather than normalizing them', () => {
  for (const link of ['kudium://tab/one?group=%ZZ', 'kudium://tab/one?group=%FF', 'kudium://tab/one?group=wo\nrk'])
    expect(parseTabReference(link)).toBeUndefined();
});
