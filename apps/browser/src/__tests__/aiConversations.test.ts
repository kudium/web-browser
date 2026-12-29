import fs from 'fs';
import os from 'os';
import path from 'path';
import type { safeStorage } from 'electron';
import { AIConversationStore } from '../main/aiConversations';

const storage = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => 'keychain',
  encryptString: (text: string) =>
    Buffer.from(Buffer.from(text).toString('base64')),
  decryptString: (data: Buffer) =>
    Buffer.from(data.toString(), 'base64').toString(),
} as unknown as typeof safeStorage;
let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudiumbrowser-chats-test-'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
it('preserves reactions across encrypted restart and targets duplicate answers by ID', () => {
  const file = path.join(root, 'chats.bin');
  const store = new AIConversationStore(file, storage);
  const id = store.current().id;
  store.current().history.push({ type:'message', text:'Same answer', messageId:'first' }, { type:'message', text:'Same answer', messageId:'second' });
  store.react(id,'second','love');
  const restored = new AIConversationStore(file, storage);
  expect(restored.current().history[0]).not.toHaveProperty('reaction');
  expect(restored.current().history[1]).toMatchObject({messageId:'second',reaction:'love'});
  restored.react(id,'second',null);
  expect(new AIConversationStore(file,storage).current().history[1]).not.toHaveProperty('reaction');
  expect(() => restored.react(id,'missing','helpful')).toThrow('no longer available');
  expect(() => restored.react(id,'second','bad' as any)).toThrow('Invalid');
});

it('gives legacy replies stable IDs and removes invalid saved reactions', () => {
  const file = path.join(root,'chats.bin'), store = new AIConversationStore(file,storage);
  store.current().history.push({type:'message',text:'Legacy',reaction:'invalid' as any});store.save();
  const restored = new AIConversationStore(file,storage);
  expect(restored.current().history[0]).toHaveProperty('messageId');
  expect(restored.current().history[0]).not.toHaveProperty('reaction');
  restored.save();
  expect(new AIConversationStore(file,storage).current().history[0]).toEqual(restored.current().history[0]);
});

it('saves a reaction on a built-in decision question and rejects external messages', () => {
  const store = new AIConversationStore(path.join(root,'chats.bin'),storage);
  store.current().history.push({type:'message',text:'Continue?',messageId:'decision',feedbackId:'pending'}, {type:'message',text:'External',messageId:'external',source:'external'});
  store.react(store.current().id,'decision','helpful');
  expect(store.current().history[0]).toHaveProperty('reaction','helpful');
  expect(() => store.react(store.current().id,'external','helpful')).toThrow('no longer available');
});
it.each([true, false])(
  'preserves private-data status %s across restart, including an empty history',
  (privateData) => {
    const file = path.join(root, 'chats.bin');
    const store = new AIConversationStore(file, storage);
    store.current().privateData = privateData;
    store.save();
    expect(new AIConversationStore(file, storage).current().privateData).toBe(
      privateData
    );
  }
);
it.each([true, false])(
  'does not classify ordinary legacy history as saved-data disclosure when nonempty is %s',
  (nonempty) => {
    const file = path.join(root, 'chats.bin');
    const store = new AIConversationStore(file, storage);
    if (nonempty)
      store.current().history.push({ type: 'message', text: 'Legacy reply' });
    delete store.current().privateData;
    store.save();
    expect(new AIConversationStore(file, storage).current().privateData).toBe(
      false
    );
  }
);
it('isolates histories, drafts, and checkpoint state, and restores the selected chat securely', () => {
  const file = path.join(root, 'chats.bin');
  const store = new AIConversationStore(file, storage);
  const a = store.current().id;
  store
    .current()
    .history.push(
      { type: 'user', text: 'Alpha private task' },
      { type: 'message', text: 'Alpha answer' }
    );
  store.current().draft = 'Alpha draft';
  store.current().checkpoint = {
    messages: [{ role: 'user', content: 'Alpha' }],
    step: 1,
    endpoint: 'https://example.com',
    expires: Date.now() + 60000,
  };
  store.save();
  store.create('work');
  const b = store.current().id;
  expect(store.current().history).toEqual([]);
  expect(store.current().checkpoint).toBeUndefined();
  store.current().history.push({ type: 'user', text: 'Beta task' });
  store.current().draft = 'Beta draft';
  store.save();
  store.select(a);
  expect(store.current().draft).toBe('Alpha draft');
  expect(
    store.snapshot().history.some((event) => event.text.includes('Beta'))
  ).toBe(false);
  expect(store.current().checkpoint).toBeDefined();
  expect(fs.readFileSync(file).toString()).not.toContain('Alpha private task');
  const restored = new AIConversationStore(file, storage);
  expect(restored.current().id).toBe(a);
  expect(restored.current().checkpoint).toBeDefined();
  restored.select(b);
  expect(restored.current().draft).toBe('Beta draft');
  expect(restored.current().checkpoint).toBeUndefined();
});
it('keeps sensitive chat data in memory when encryption is unavailable', () => {
  const file = path.join(root, 'chats.bin');
  const store = new AIConversationStore(file, {
    ...storage,
    isEncryptionAvailable: () => false,
  } as typeof safeStorage);
  store.current().history.push({ type: 'user', text: 'Private draft' });
  store.save();
  expect(fs.existsSync(file)).toBe(false);
  expect(store.snapshot().storageNotice).toContain('secure local storage');
  expect(store.snapshot().history).toHaveLength(1);
});
it('preserves chat recovery data and reports failed saves without dropping current work', () => {
  const file = path.join(root, 'chats.bin');
  fs.writeFileSync(file, 'corrupt encrypted fixture');
  const store = new AIConversationStore(file, storage);
  expect(fs.readFileSync(`${file}.recovery`, 'utf8')).toBe(
    'corrupt encrypted fixture'
  );
  store.current().history.push({ type: 'user', text: 'New work' });
  const rename = jest.spyOn(fs, 'renameSync').mockImplementationOnce(() => {
    throw new Error('Disk full');
  });
  store.save();
  rename.mockRestore();
  expect(store.snapshot().storageNotice).toContain('Could not save');
  expect(store.snapshot().history[0].text).toBe('New work');
});
it('deletion affects only the selected chat and always leaves a usable context', () => {
  const store = new AIConversationStore(path.join(root, 'chats.bin'), storage);
  const a = store.current().id;
  store.create();
  const b = store.current().id;
  store.delete(a);
  expect(store.snapshot().conversations.map((chat) => chat.id)).toEqual([b]);
  store.delete(b);
  expect(store.snapshot().conversations).toHaveLength(1);
  expect(store.current().id).not.toBe(b);
});

it('preserves generated titles and user renames across messages and restart', () => {
  const file = path.join(root, 'chats.bin');
  const store = new AIConversationStore(file, storage);
  const { id } = store.current();
  store
    .current()
    .history.push({ type: 'user', text: 'Investigate the slow checkout flow' });
  store.save();
  store.rename(id, 'Checkout performance', 'ai');
  store.current().history.push({ type: 'user', text: 'Another request' });
  store.save();
  expect(store.current().title).toBe('Checkout performance');
  store.rename(id, 'My checkout investigation');
  store.rename(id, 'Late AI suggestion', 'ai');
  expect(new AIConversationStore(file, storage).current().title).toBe(
    'My checkout investigation'
  );
  expect(() => store.rename(id, '   ')).toThrow('chat name');
  expect(() => store.rename(id, 'x'.repeat(71))).toThrow('chat name');
});

it('keeps newest-created chat order stable through selection, draft saves, renaming, and restart', () => {
  const file = path.join(root, 'chats.bin');
  const store = new AIConversationStore(file, storage);
  const first = store.current().id;
  store.create();
  const second = store.current().id;
  store.create();
  const third = store.current().id;
  const order = () => store.snapshot().conversations.map((chat) => chat.id);
  expect(order()).toEqual([third, second, first]);
  store.select(first);
  store.current().draft = 'Continue the oldest chat';
  store.save();
  store.rename(first, 'Renamed oldest chat');
  expect(order()).toEqual([third, second, first]);
  expect(
    new AIConversationStore(file, storage)
      .snapshot()
      .conversations.map((chat) => chat.id)
  ).toEqual([third, second, first]);
});

it('persists manual chat order independently of selection and deletes attached metadata with its chat', () => {
  const file = path.join(root, 'chats.bin');
  const store = new AIConversationStore(file, storage);
  const a = store.current().id;
  store.current().history.push({
    type: 'user',
    text: 'Review',
    attachments: [{ id: 'file', name: 'notes.txt', kind: 'document' }],
    contexts: [{ id: 'page', name: 'Example', kind: 'tab' }],
  });
  store.create();
  const b = store.current().id;
  store.create();
  const c = store.current().id;
  store.reorder(a, c);
  expect(store.snapshot().conversations.map((chat) => chat.id)).toEqual([
    a,
    c,
    b,
  ]);
  store.reorder(a, null);
  store.select(a);
  expect(
    new AIConversationStore(file, storage)
      .snapshot()
      .conversations.map((chat) => chat.id)
  ).toEqual([c, b, a]);
  expect(
    new AIConversationStore(file, storage).snapshot().history[0]
  ).toHaveProperty('attachments');
  store.delete(a);
  expect(store.find(a)).toBeUndefined();
  expect(new AIConversationStore(file, storage).find(a)).toBeUndefined();
});

it('persists the chat recipient across restart and isolates it between chats', () => {
  const file = path.join(root, 'chats.bin');
  const store = new AIConversationStore(file, storage);
  const first = store.current().id;
  store.current().privateRecipient = 'provider/model/credential-fingerprint';
  store.save();
  const restored = new AIConversationStore(file, storage);
  expect(restored.current().privateRecipient).toBe(
    'provider/model/credential-fingerprint'
  );
  restored.create();
  expect(restored.current().privateRecipient).toBeUndefined();
  restored.select(first);
  expect(restored.current().privateRecipient).toBe(
    'provider/model/credential-fingerprint'
  );
});

it('removes immediately and undo restores chat history, draft, notes and selection', () => {
  jest.useFakeTimers();
  try {
    const store = new AIConversationStore(
      path.join(root, 'chats.bin'),
      storage
    );
    const chat = store.current();
    chat.history.push({ type: 'user', text: 'Keep my history' });
    chat.draft = 'Unsent draft';
    chat.attachmentIds = ['attachment'];
    store.save();
    const finalize = jest.fn();
    store.deleteWithUndo(chat.id, finalize);
    expect(store.find(chat.id)).toBeUndefined();
    expect(store.snapshot().undoDeletion?.id).toBe(chat.id);
    store.undoDelete(chat.id);
    expect(store.current()).toBe(chat);
    expect(store.snapshot().conversations).toHaveLength(1);
    expect(chat.draft).toBe('Unsent draft');
    expect(chat.attachmentIds).toEqual(['attachment']);
    jest.advanceTimersByTime(10000);
    expect(finalize).not.toHaveBeenCalled();
    expect(store.snapshot().undoDeletion).toBeUndefined();
  } finally {
    jest.useRealTimers();
  }
});

it('finalizes only after the undo deadline and rejects expired undo', () => {
  jest.useFakeTimers();
  try {
    const store = new AIConversationStore(
      path.join(root, 'chats.bin'),
      storage
    );
    const { id } = store.current();
    const finalize = jest.fn();
    store.deleteWithUndo(id, finalize);
    jest.advanceTimersByTime(9999);
    expect(finalize).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(finalize).toHaveBeenCalledTimes(1);
    expect(() => store.undoDelete(id)).toThrow('expired');
  } finally {
    jest.useRealTimers();
  }
});

it('keeps work in the replacement chat and finalizes the earlier deletion on another delete', () => {
  jest.useFakeTimers();
  try {
    const store = new AIConversationStore(
      path.join(root, 'chats.bin'),
      storage
    );
    const first = store.current().id;
    const finalize = jest.fn();
    store.deleteWithUndo(first, finalize);
    store.current().draft = 'New work';
    store.undoDelete(first);
    expect(store.snapshot().conversations).toHaveLength(2);
    store.deleteWithUndo(first, finalize);
    const second = store.current().id;
    const secondFinalize = jest.fn();
    store.deleteWithUndo(second, secondFinalize);
    expect(finalize).toHaveBeenCalledTimes(1);
    expect(() => store.undoDelete(first)).toThrow('expired');
    store.undoDelete(second);
    expect(secondFinalize).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

it('preserves budget-pause continuation within its chat after the short recovery window', () => {
  const file = path.join(root, 'chats.bin');
  const store = new AIConversationStore(file, storage);
  const value = {
    pauseKind: 'budget' as const,
    messages: [
      { role: 'user', content: 'Finish the hook' },
      { role: 'tool', tool_call_id: 'saved-hook', content: 'Hook saved' },
    ],
    step: 0,
    endpoint: 'http://localhost:11434/v1',
    expires: Date.now() + 24 * 60 * 60 * 1000,
  };
  store.current().checkpoint = value;
  store.save();
  const now = Date.now();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 60 * 60 * 1000);
  try {
    expect(new AIConversationStore(file, storage).current().checkpoint).toEqual(
      value
    );
  } finally {
    clock.mockRestore();
  }
});

it('keeps project and browser-wide histories separate and resumes each after restart', () => {
  const file = path.join(root, 'chats.bin');
  const store = new AIConversationStore(file, storage);
  const project = store.current();
  project.engineProject = { groupId: 'atlas', root: '/atlas', name: 'Atlas' };
  project.history.push({ type: 'user', text: 'Project request' });
  project.draft = 'Project draft';
  store.openWorkspace(null);
  const wide = store.current();
  expect(wide).toMatchObject({history: [], draft: '', groupId: null});
  expect(wide.engineProject).toBeUndefined();
  wide.draft = 'Browser draft';
  store.openWorkspace('atlas');
  expect(store.current()).toBe(project);
  const restored = new AIConversationStore(file, storage);
  expect(restored.current().draft).toBe('Project draft');
  restored.openWorkspace(null);
  expect(restored.current()).toMatchObject({id: wide.id, draft:'Browser draft',history:[]});
  restored.openWorkspace('atlas');
  expect(restored.current().engineProject).toEqual(project.engineProject);
  expect(restored.snapshot().conversations).toHaveLength(2);
  restored.create('atlas');
  restored.current().engineProject = project.engineProject;
  restored.openWorkspace(null);
  expect(restored.current().id).not.toBe(wide.id);
  expect(restored.current().draft).toBe('');
});

it('rejects a stale draft write and accepts a repeated save of the same text', () => {
  const store = new AIConversationStore(path.join(root, 'chats.bin'), storage);
  const id = store.current().id;
  store.updateDraft(id, 'Initial', '');
  store.updateDraft(id, 'Newer edit', 'Initial');
  expect(() => store.updateDraft(id, 'Newer edit', 'Initial')).not.toThrow();
  expect(() => store.updateDraft(id, '', 'Initial')).toThrow('changed in another window');
  expect(store.snapshot().draft).toBe('Newer edit');
});
