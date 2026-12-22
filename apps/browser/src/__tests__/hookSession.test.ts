/** @jest-environment node */
import { EventEmitter } from 'events';
import { HookSessions } from '../main/aiHookSession';
import { HookTimeline } from '../browser/hookSession';

const mockChange = jest.fn(),
  mockClose = jest.fn(),
  mockWrite = jest.fn();
let mockConfig: any;
jest.mock('../main/siteSettings', () => ({
  getSiteSettings: () => ({ developer: mockConfig }),
  updateSiteSettings: (_p: any, _o: any, v: any) => {
    mockWrite();
    mockConfig = v.developer;
  },
}));
jest.mock('../main/siteDeveloper', () => ({
  liveHookRuntime: () => ({
    close: mockClose,
    change: mockChange,
    commit: (write: () => void) => write(),
  }),
  developerState: () => ({ logs: [] }),
}));
jest.mock('../main/hookNotifications', () => ({
  hookNotifications: () => ({ redact: (s: string) => s }),
}));
jest.mock('../main/hookPanels', () => ({ editingPanels: () => [] }));
jest.mock('../main/hookSessionMedia', () => ({}));
jest.mock('../main/hookMarketplace', () => ({}));
jest.mock('../main/hookSessionPublish', () => ({
  prepareHookPublication: async () => ({
    email: 'author@example.org',
    pkg: { name: 'Focus', sites: [], license: 'MIT', description: 'Demo' },
    summary: { changes: 'CSS' },
  }),
  publishPrepared: async () => ({ id: 'demo', version: 1, published: true }),
}));
const hook = {
  id: 'demo',
  name: 'Focus',
  path: '/*',
  enabled: true,
  css: 'body{color:red}',
  after: '',
  before: '',
};
function setup() {
  jest.clearAllMocks();
  mockConfig = {
    enabled: true,
    before: '',
    after: '',
    css: '',
    hooks: [{ ...hook, id: 'sibling' }],
  };
  const contents = Object.assign(new EventEmitter(), {
    getURL: () => 'https://example.org/show',
    isDestroyed: () => false,
  });
  const review = jest.fn(
    async (
      _options: any,
    ): Promise<{ response: number; checkboxChecked?: boolean }> => ({
      response: 1,
    }),
  );
  const b = {
    owner: {},
    agent: 'Codex',
    contents: contents as any,
    tabId: 'a',
    profile: 'p',
    groupId: 'g',
    review,
    valid: jest.fn(() => true),
    privateMode: false,
    changed: jest.fn(),
  };
  const sessions = new HookSessions(() => {});
  const call = (sessionAction: string, args: any = {}, owner = b.owner) =>
    sessions.execute(
      { ...b, owner },
      { sessionAction, ...args },
      new AbortController().signal,
      () => {},
    ) as Promise<any>;
  const start = async () => {
    const { sessionId, revision } = await call('start', {
      hookId: 'demo',
      reason: 'make navigation clear',
    });
    return { sessionId, revision };
  };
  return { start, call, review, sessions, b, contents };
}
test('linking a reviewed listing leaves disabled site settings unchanged', async () => {
  const { start, call, review, sessions } = setup();
  mockConfig = {
    ...mockConfig,
    enabled: false,
    hooks: [{ ...hook, enabled: false }],
  };
  const id = await start();
  await call('prepare', id);
  review.mockResolvedValueOnce({ response: 1, checkboxChecked: true });
  expect(await call('publish', id)).toMatchObject({ localLinkSaved: true });
  expect(mockConfig).toMatchObject({
    enabled: false,
    hooks: [{ enabled: false, publication: { version: 1 } }],
  });
  sessions.stop();
});
test('CSS edits share a grant, scripts and saving require review, server preserves siblings', async () => {
  const { start, call, review, sessions } = setup();
  const id = await start();
  const next = await call('preview', { ...id, hook });
  expect(next.dirty).toBe(true);
  expect(mockWrite).not.toHaveBeenCalled();
  expect(review).toHaveBeenCalledTimes(1);
  await expect(call('preview', { ...id, hook })).rejects.toThrow('stale');
  await expect(call('inspect', {}, {})).rejects.toThrow('Another assistant');
  const rev = { ...id, revision: next.revision };
  review.mockResolvedValueOnce({ response: 0 });
  await expect(
    call('preview', { ...rev, hook: { ...hook, after: 'log(1)' } }),
  ).rejects.toThrow('declined');
  expect(mockChange).toHaveBeenCalledTimes(1);
  expect(await call('save', rev)).toMatchObject({
    saved: true,
    verified: true,
  });
  expect(mockConfig.hooks.map((h: any) => h.id)).toEqual(['sibling', 'demo']);
  expect(review).toHaveBeenCalledTimes(3);
  sessions.stop();
});
test('controls compare, undo and discard without persistence', async () => {
  const { start, call, sessions } = setup();
  const id = await start();
  await call('preview', { ...id, hook });
  await sessions.control(id.sessionId, 'original', 1);
  expect(mockChange).toHaveBeenLastCalledWith(undefined);
  await sessions.control(id.sessionId, 'restore', 2);
  expect(mockChange).toHaveBeenLastCalledWith(hook);
  await sessions.control(id.sessionId, 'undo', 3);
  await sessions.control(id.sessionId, 'redo', 4);
  await sessions.control(id.sessionId, 'discard', 5);
  expect(mockClose).toHaveBeenCalledTimes(1);
  expect(mockWrite).not.toHaveBeenCalled();
  expect(sessions.states()).toHaveLength(0);
});
test('changes to saved hooks and permissions invalidate the edit', async () => {
  const { start, call, b, sessions } = setup();
  const id = await start();
  mockConfig = { ...mockConfig, css: 'main{}' };
  await expect(call('preview', { ...id, hook })).rejects.toThrow('changed');
  expect(sessions.states()).toHaveLength(0);
  await start();
  b.valid.mockReturnValue(false);
  await expect(call('inspect')).rejects.toThrow('changed');
  expect(mockChange).not.toHaveBeenCalled();
});
test('same URL navigation during the grant cancels start', async () => {
  const { start, review, contents } = setup();
  review.mockImplementationOnce(async () => {
    contents.emit('did-start-navigation', {}, contents.getURL(), false, true);
    return { response: 1 };
  });
  await expect(start()).rejects.toThrow('changed');
});
test('history retains the baseline and invalidates the redo branch', () => {
  const t = new HookTimeline(0);
  for (let i = 1; i < 31; i++) t.add(i);
  for (let i = 0; i < 20; i++) t.move('undo');
  expect(t.draft).toBe(0);
  t.add(99);
  expect(t.redo).toBe(false);
});
