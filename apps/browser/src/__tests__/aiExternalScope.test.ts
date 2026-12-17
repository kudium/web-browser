/** @jest-environment node */
import {
  AIExternalScopeMemory,
  EXTERNAL_SCOPE_MEMORY_MS,
  aiLinkedGroupOutsideScope,
  aiOtherGroups,
} from '../main/aiExternalScope';
import type { IApp } from '../types';

const tab = (id: string, sessionId: string, extra = {}): IApp =>
  ({ id, name: id, sessionId, sessionName: 'Socials', url: 'https://x.test', icon: '', ...extra } as IApp);
const tabs = [tab('a', 'one', { collectionName: 'Kudium' }), tab('b', 'two', { collectionName: 'KudiTrust' })];
const one = '["one","default"]';
const two = '["two","default"]';
const base = { tabs, inherited: one, preferred: null };

it('returns an app to its group, without sharing it with other apps', () => {
  const memory = new AIExternalScopeMemory();
  memory.remember('app', two);
  expect(memory.initial('app', { ...base, policy: 'always-allow' })).toBe(two);
  expect(memory.initial('other', { ...base, policy: 'always-allow' })).toBeNull();
  expect(memory.initial('other', { ...base, policy: 'always-allow', preferred: one })).toBe(one);
  memory.forget('app');
  expect(memory.initial('app', { ...base, policy: 'always-allow' })).toBeNull();
});

it('never widens access on its own under stricter settings', () => {
  const memory = new AIExternalScopeMemory();
  for (const policy of ['ask-every-time', 'ask-per-session', 'disallow'] as const)
    expect(memory.initial('app', { ...base, policy })).toBe(one);
});

it('expires when idle, stays while used and ignores closed groups', () => {
  let now = 0;
  const memory = new AIExternalScopeMemory(() => now);
  memory.remember('app', two);
  now = EXTERNAL_SCOPE_MEMORY_MS - 1;
  memory.touch('app', one);
  memory.touch('app', two);
  now += EXTERNAL_SCOPE_MEMORY_MS - 1;
  expect(memory.initial('app', { ...base, policy: 'always-allow' })).toBe(two);
  expect(memory.initial('app', { ...base, tabs: [tabs[0]], policy: 'always-allow' })).toBeNull();
  now += 2;
  expect(memory.initial('app', { ...base, policy: 'always-allow' })).toBeNull();
});

it('tells same-named groups apart and recognises links outside the scope', () => {
  expect(aiOtherGroups(tabs, null)).toEqual([]);
  expect(aiOtherGroups(tabs, one)).toEqual([
    { id: two, name: 'Socials', collectionName: 'KudiTrust', deepLink: 'kudium://group/two?space=default' },
  ]);
  expect(aiLinkedGroupOutsideScope(tabs, 'kudium://tab/b?group=two&space=default', one)).toBe(two);
  expect(aiLinkedGroupOutsideScope(tabs, 'kudium://group/one?space=default', one)).toBeUndefined();
  expect(aiLinkedGroupOutsideScope(tabs, 'kudium://group/gone?space=default', one)).toBeUndefined();
  expect(aiLinkedGroupOutsideScope(tabs, '@socials', one)).toBeUndefined();
});
