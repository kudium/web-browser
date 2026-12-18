/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import vm from 'vm';
import ts from 'typescript';
import { PasswordVault } from '../main/passwordManager/vault';
import { listAINoteData } from '../main/aiNoteReads';
import { aiGroupId } from '../browser/aiGroups';
import { personalDataScope } from '../utils/groups';
import { localDay } from '../browser/todos';
import type { VaultItem } from '../browser/passwordManager';
let directory: string, vault: PasswordVault;
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-notes-'));
  let notes: VaultItem[] = [];
  vault = new PasswordVault(
    path.join(directory, 'vault.json'),
    Date.now,
    undefined,
    undefined,
    undefined,
    {
      load: () => notes,
      save: (items) => {
        notes = items;
      },
    },
  );
});
afterEach(() => {
  vault.lock();
  fs.rmSync(directory, { recursive: true, force: true });
});
function save(id: string, scope?: string, allowAI = true) {
  vault.save(
    {
      id,
      kind: 'note',
      title: 'Tasks',
      notes: '',
      origin: '',
      username: '',
      password: '',
      fields: [],
      allowAI,
      todo: {
        items: [
          {
            id: `task-${id}`,
            title: `Track ${id}`,
            today: localDay(),
            details: 'Check the retry logs.',
          },
        ],
      },
    },
    scope,
  );
}
it('finds and reads todo contents while the password vault is locked/uninitialized', () => {
  save('DEL-1630', 'group:delight');
  expect(vault.status().locked).toBe(true);
  expect(vault.search('DEL-1630', 'group:delight')[0]).toMatchObject({
    id: 'DEL-1630',
    excerpt: '',
  });
  expect(vault.readSafe('DEL-1630', 'group:delight').notes).toContain(
    'Track DEL-1630',
  );
  expect(vault.readSafe('DEL-1630', 'group:delight').notes).toContain(
    'Check the retry logs.',
  );
});
it('excludes opt-outs and other groups, includes shared tasks, and observes revocation', () => {
  save('shared');
  save('mine', 'group:a');
  save('private', 'group:a', false);
  save('other', 'group:b');
  expect(
    listAINoteData(vault, 'group:a', {}, true).todos?.map(
      (item) => item.recordId,
    ),
  ).toEqual(['shared', 'mine']);
  const result = listAINoteData(vault, 'group:a', {}, true);
  expect(result).toMatchObject({ listsNotSharedWithAI: 1, notice: expect.stringContaining('not shared with AI') });
  expect(JSON.stringify(result)).not.toContain('Track private');
  expect(listAINoteData(vault, 'group:b', {}, true)).toMatchObject({ listsNotSharedWithAI: undefined, notice: undefined });
  expect(vault.search('other', 'group:a')).toEqual([]);
  vault.save({ ...vault.edit('mine', 'group:a'), allowAI: false }, 'group:a');
  expect(
    listAINoteData(vault, 'group:a', {}, false).notes?.map(
      (item) => item.recordId,
    ),
  ).toEqual(['shared']);
  expect(() => vault.readSafe('mine', 'group:a')).toThrow(/AI access disabled/);
});
it('respects global Personal Data AI disable and protected notes', () => {
  save('public');
  vault.unlock('a unique test credential', true);
  vault.settings(true, true, true);
  vault.save({ ...vault.edit('public'), sensitive: true });
  expect(listAINoteData(vault, undefined, {}, false).notes).toEqual([]);
  vault.settings(true, true, false);
  expect(() => listAINoteData(vault, undefined, {}, true)).toThrow(
    /AI access is disabled/,
  );
});
it('filters Today, returns completed state and paginates bounded details', () => {
  save('one');
  const note = vault.edit('one');
  vault.save({
    ...note,
    todo: {
      items: [
        ...note.todo!.items,
        { id: 'later', title: 'Later' },
        {
          id: 'done',
          title: 'Done',
          today: localDay(),
          completedAt: new Date().toISOString(),
        },
        {
          id: 'long',
          title: 'Long',
          today: localDay(),
          details: 'x'.repeat(30000),
        },
      ],
    },
  });
  const first = listAINoteData(
    vault,
    undefined,
    { today: true, limit: 1 },
    true,
  );
  expect(first.total).toBe(2);
  expect(first.nextOffset).toBe(1);
  const second = listAINoteData(
    vault,
    undefined,
    { today: true, offset: 1 },
    true,
  );
  expect(second.todos?.[0]).toMatchObject({
    taskId: 'long',
    id: 'long',
    contentTruncated: true,
  });
  expect(String(second.todos?.[0].details)).toHaveLength(2000);
  expect(
    listAINoteData(vault, undefined, { today: false }, true).todos?.[0].id,
  ).toBe('later');
  expect(listAINoteData(vault, undefined, {}, true).total).toBe(4);
  expect(() =>
    listAINoteData(vault, undefined, { limit: 101 }, true),
  ).toThrow();
});
it('routes MCP saved-data reads by group metadata without waking or selecting a tab', async () => {
  save('DEL-1630', 'group:delight');
  const source = fs.readFileSync(path.join(__dirname, '../main/ai.ts'), 'utf8');
  const start = source.indexOf('    const isNoteRead = '),
    end = source.indexOf("    if (name === 'create_todo')", start);
  const reads = source.indexOf('    const dataOrigin = '),
    gate = source.indexOf('    if (!tab || !id) throw', reads);
  const body =
    source.slice(start, end) +
    source.slice(reads, gate) +
    "throw new Error('Unsupported test operation');";
  const tabs = [
    {
      id: 'sleeping',
      sessionId: 'delight',
      name: 'Sleeping page',
      url: 'https://example.com',
    },
  ];
  const contents = jest.fn(() => undefined),
    select = jest.fn();
  const context = vm.createContext({
    tabs,
    groupId: null,
    AI_SCOPE_HINT: '',
    workingTabId: undefined,
    executionState: () => ({ groupId: null, workingTabId: undefined }),
    controllers: { claim: jest.fn() },
    access: { contents, focused: () => undefined },
    aiGroupId,
    personalDataScope,
    emit: select,
    passwordVault: () => vault,
    getBrowserPreferences: () => ({ aiFollowUps: true }),
    readEnabledData: (_tab: unknown, _signal: unknown, read: () => unknown) =>
      read(),
    listAINoteData,
    signal: new AbortController().signal,
  });
  const run = vm.runInContext(
    ts.transpileModule(`async function execute(name,args){${body}};execute`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText,
    context,
  );
  const listed = await run('list_todos', {
    groupId: aiGroupId(tabs[0] as never),
    today: true,
  });
  expect(listed.todos[0].title).toBe('Track DEL-1630');
  const read = await run('read_personal_data', {
    groupId: aiGroupId(tabs[0] as never),
    recordId: 'DEL-1630',
  });
  expect(read.notes).toContain('Track DEL-1630');
  await expect(run('list_todos', { groupId: 'outside' })).rejects.toThrow(
    /outside AI scope/,
  );
  expect(
    contents.mock.results.every((result) => result.value === undefined),
  ).toBe(true);
});
