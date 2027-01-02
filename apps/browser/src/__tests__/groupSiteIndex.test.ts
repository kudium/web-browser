import { aiGroupId } from '../browser/aiGroups';
import { rememberLinkRoute } from '../browser/linkRouting';
import {
  filterGroupSuggestions,
  groupSiteIndex,
  groupSuggestions,
} from '../utils/groupSiteIndex';
import type { IApp } from '../types';

const spaces = [
  { id: 'default', name: 'Personal' },
  { id: 'work', name: 'Studio' },
];
const mail = new URL('https://mail.google.com/inbox?link=secret#message');
const tab = (
  id: string,
  host = 'mail.google.com',
  sessionId = id,
  spaceId = 'default',
): IApp => ({
  id,
  name: id,
  sessionId,
  spaceId,
  url: 'https://' + host + '/path',
  icon: '',
});
const work = { ...tab('Café'), sessionSlug: 'team' };
const other = tab('Other', 'mail.google.com', work.sessionId, 'work');

it('routes only exact single-group hosts and deduplicates tabs within the group', () => {
  const index = groupSiteIndex(
    [
      work,
      tab('duplicate', 'MAIL.GOOGLE.com.', work.sessionId),
      { ...other, archived: true },
      tab('temporary', 'mail.google.com', 'quick:default'),
      tab('gone', 'mail.google.com', 'gone', 'deleted'),
      { ...tab('broken'), url: 'invalid' },
    ],
    spaces,
  );
  expect(index.destination(mail, [])?.source).toBe(work);
  expect(index.byHost.get(mail.hostname)?.size).toBe(1);
  expect(
    index.destination(new URL('https://calendar.google.com'), []),
  ).toBeUndefined();
  expect(
    index.destination(new URL('https://mail.google.com.example.org'), []),
  ).toBeUndefined();
  expect(index.destination(new URL('file:///tmp/doc'), [])).toBeUndefined();
  expect(
    groupSiteIndex([work, other], spaces).destination(mail, []),
  ).toBeUndefined();
  expect(
    groupSiteIndex(
      [{ ...work, url: 'https://different.com' }, other],
      spaces,
    ).destination(mail, [])?.source,
  ).toBe(other);
  expect(groupSiteIndex([], spaces).destination(mail, [])).toBeUndefined();
});

it('honors configured rules first and saves exact choices without changing sibling routes', () => {
  const broad = {
    id: 'all',
    hostname: 'google.com',
    includeSubdomains: true,
    enabled: true,
    spaceId: 'work',
  };
  const index = groupSiteIndex([work, other], spaces);
  expect(groupSiteIndex([work], spaces).destination(mail, [broad])).toEqual({
    spaceId: 'work',
    source: undefined,
  });
  const rules = rememberLinkRoute([broad], mail.hostname, other);
  expect(index.destination(mail, rules)?.source).toBe(other);
  expect(
    index.destination(new URL('https://calendar.google.com'), rules)?.spaceId,
  ).toBe('work');
  expect(rememberLinkRoute(rules, mail.hostname, work)).toEqual([
    { ...rules[0], spaceId: 'default', groupId: aiGroupId(work) },
    broad,
  ]);
  expect(
    index.destination(mail, [{ ...rules[0], groupId: 'deleted' }]),
  ).toBeUndefined();
});

it('ranks current, exact, related and recent groups with no duplicate or locked site disclosure', () => {
  const current = tab('Current', 'example.com');
  const recent = tab('Recent', 'example.net');
  const related = tab('Calendar', 'calendar.google.com');
  const locked = tab('Locked', 'hidden.google.com');
  const index = groupSiteIndex(
    [tab('Last', 'localhost'), related, work, current, other, recent, locked],
    spaces,
  );
  const rows = groupSuggestions(
    index,
    mail.hostname,
    current,
    [recent, other, other],
    (item) => item === locked,
  );
  expect(rows.map((row) => row.name)).toEqual([
    'Current',
    'Other',
    'Café',
    'Calendar',
    'Recent',
    'Last',
    'Locked',
  ]);
  expect(filterGroupSuggestions(rows, 'cafe @team personal')[0].source).toBe(
    work,
  );
  expect(filterGroupSuggestions(rows, 'mail.google.com Studio')[0].source).toBe(
    other,
  );
  expect(filterGroupSuggestions(rows, 'hidden')).toEqual([]);
  expect(filterGroupSuggestions(rows, 'path')).toEqual([]);
  expect(rows.at(-1)?.reason).toBe('');
  expect(
    groupSiteIndex([tab('Tenant', 'one.github.io')], spaces).related(
      'two.github.io',
    ),
  ).toBeUndefined();
});
