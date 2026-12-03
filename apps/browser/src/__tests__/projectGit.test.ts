/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import {
  projectGit,
  validGitRequest,
  watchProjectGit,
} from '../main/projectGit';
import type { ProjectGitState } from '../browser/projectGit';
let root: string;
const git = (...args: string[]) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
const state = async (folder = root) =>
  (await projectGit(folder, { action: 'status' })).state!;
const write = (file: string, text: string) =>
  fs.writeFileSync(path.join(root, file), text);
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-git-'));
  git('init', '-b', 'main');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
it('discards only unstaged selected changes, preserving staged contents and unrelated files', async () => {
  write('a.txt', 'initial\n');
  write('b.txt', 'initial\n');
  git('add', '.');
  git('commit', '-m', 'feat: initial');
  write('a.txt', 'staged\n');
  git('add', 'a.txt');
  write('a.txt', 'working\n');
  write('b.txt', 'other\n');
  const snapshot = await state();
  await projectGit(root, {
    action: 'discard',
    side: 'unstaged',
    paths: ['a.txt'],
    version: snapshot.version,
  });
  expect(fs.readFileSync(path.join(root, 'a.txt'), 'utf8')).toBe('staged\n');
  expect(git('show', ':a.txt')).toBe('staged\n');
  expect(fs.readFileSync(path.join(root, 'b.txt'), 'utf8')).toBe('other\n');
  write('new.txt', 'new\n');
  await expect(
    projectGit(root, {
      action: 'discard',
      side: 'unstaged',
      paths: ['new.txt'],
      version: (await state()).version,
    }),
  ).rejects.toThrow('tracked unstaged');
});
it('stashes selected changes and returns bounded file history without modifying unrelated changes', async () => {
  write('a.txt', 'initial\n');
  write('b.txt', 'initial\n');
  git('add', '.');
  git('commit', '-m', 'feat: initial');
  write('a.txt', 'selected\n');
  write('b.txt', 'other\n');
  let snapshot = await state();
  const history = await projectGit(root, {
    action: 'history',
    side: 'unstaged',
    path: 'a.txt',
    version: snapshot.version,
  });
  expect(history.history).toEqual([
    expect.objectContaining({ subject: 'feat: initial', author: 'Fixture' }),
  ]);
  await projectGit(root, {
    action: 'stash',
    side: 'unstaged',
    paths: ['a.txt'],
    version: snapshot.version,
  });
  expect(fs.readFileSync(path.join(root, 'a.txt'), 'utf8')).toBe('initial\n');
  expect(fs.readFileSync(path.join(root, 'b.txt'), 'utf8')).toBe('other\n');
  expect(git('stash', 'list')).toContain('Kudium: selected changes');
  expect(git('stash', 'show', '--name-only')).toBe('a.txt\n');
  snapshot = await state();
  expect(
    validGitRequest({
      action: 'stash',
      side: 'unstaged',
      paths: ['../secret'],
      version: snapshot.version,
    }),
  ).toBe(false);
});
it('amends the reviewed HEAD, including a message-only amend, while preserving unstaged changes', async () => {
  write('a.txt', 'initial\n');
  git('add', '.');
  git('commit', '-m', 'feat: initial');
  let snapshot = await state();
  const last = await projectGit(root, {
    action: 'last-commit',
    version: snapshot.indexVersion!,
  });
  expect(last.message).toBe('feat: initial');
  write('a.txt', 'unstaged\n');
  const result = await projectGit(root, {
    action: 'commit',
    version: snapshot.indexVersion!,
    amend: true,
    head: last.head,
    message: 'feat: revised initial',
  });
  expect(result.commit).not.toBe(last.head);
  expect(git('rev-list', '--count', 'HEAD').trim()).toBe('1');
  expect(git('show', 'HEAD:a.txt')).toBe('initial\n');
  expect(fs.readFileSync(path.join(root, 'a.txt'), 'utf8')).toBe('unstaged\n');
  snapshot = await state();
  await expect(
    projectGit(root, {
      action: 'commit',
      version: snapshot.indexVersion!,
      amend: true,
      head: last.head,
      message: 'fix: stale',
    }),
  ).rejects.toThrow('last commit changed');
  expect(git('log', '-1', '--format=%s').trim()).toBe('feat: revised initial');
});
it('blocks amending a commit containing files outside a linked subfolder and an unborn HEAD', async () => {
  await expect(
    projectGit(root, {
      action: 'last-commit',
      version: (await state()).version,
    }),
  ).rejects.toThrow('no commit');
  fs.mkdirSync(path.join(root, 'app'));
  write('app/a.txt', 'app');
  write('outside.txt', 'outside');
  git('add', '.');
  git('commit', '-m', 'feat: initial');
  const folder = path.join(root, 'app');
  const snapshot = await state(folder);
  await expect(
    projectGit(folder, {
      action: 'commit',
      version: snapshot.indexVersion!,
      amend: true,
      head: snapshot.head,
      message: 'fix: rewrite',
    }),
  ).rejects.toThrow('outside this folder');
});
it('generates from staged data and repository guidance, omits secret content, and rejects changed indexes', async () => {
  write('AGENTS.md', 'Use Conventional Commits with a browser scope.');
  write('a.txt', 'staged-content\n');
  write('.env', 'TOKEN=private-value\n');
  git('add', '.');
  write('a.txt', 'unstaged-private-work\n');
  const snapshot = await state();
  const request = {
    action: 'generate-message' as const,
    version: snapshot.indexVersion!,
    requestId: 'fixture',
  };
  const generate = jest.fn(async (_system: string, input: string) => {
    expect(input).toContain('staged-content');
    expect(input).toContain('browser scope');
    expect(input).not.toContain('unstaged-private-work');
    expect(input).not.toContain('private-value');
    return 'feat(browser): add staged content';
  });
  const result = await projectGit(root, request, () => {}, {
    signal: new AbortController().signal,
    requestText: generate,
  });
  expect(result.message).toBe('feat(browser): add staged content');
  expect(() => git('rev-parse', '--verify', 'HEAD')).toThrow();
  await expect(
    projectGit(root, request, () => {}, {
      signal: new AbortController().signal,
      requestText: async () => {
        write('new.txt', 'new');
        git('add', 'new.txt');
        return 'feat: stale';
      },
    }),
  ).rejects.toThrow('changed during generation');
});
it('cancels generation before provider work and rejects invalid amend and generation envelopes', async () => {
  write('a.txt', 'new');
  git('add', '.');
  const controller = new AbortController();
  controller.abort();
  const generate = jest.fn();
  await expect(
    projectGit(
      root,
      {
        action: 'generate-message',
        version: (await state()).indexVersion!,
        requestId: 'fixture',
      },
      () => {},
      { signal: controller.signal, requestText: generate },
    ),
  ).rejects.toThrow();
  expect(generate).not.toHaveBeenCalled();
  expect(
    validGitRequest({
      action: 'commit',
      version: 'a'.repeat(64),
      message: 'fix: x',
      amend: true,
    }),
  ).toBe(false);
  expect(
    validGitRequest({ action: 'cancel-generation', requestId: '../unsafe' }),
  ).toBe(false);
});
it('stages literal filenames, previews untracked text and unstages an unborn index without deleting data', async () => {
  for (const file of [
    'a.txt',
    '[special].txt',
    'space name.txt',
    'line\nbreak.txt',
  ])
    write(file, 'hello\n');
  let snapshot = await state();
  expect(snapshot.unstaged).toHaveLength(4);
  const diff = await projectGit(root, {
    action: 'diff',
    path: 'a.txt',
    side: 'unstaged',
    version: snapshot.version,
  });
  expect(diff.diff).toContain('+hello');
  snapshot = (
    await projectGit(root, {
      action: 'stage',
      paths: ['[special].txt', 'line\nbreak.txt'],
      version: snapshot.version,
    })
  ).state!;
  expect(snapshot.staged.map((file) => file.path)).toEqual([
    '[special].txt',
    'line\nbreak.txt',
  ]);
  snapshot = (
    await projectGit(root, {
      action: 'unstage',
      paths: ['[special].txt'],
      version: snapshot.version,
    })
  ).state!;
  expect(snapshot.staged).toHaveLength(1);
  expect(fs.existsSync(path.join(root, '[special].txt'))).toBe(true);
});
it('keeps partial staging separate, commits only the index and supports deletion and rename unstaging', async () => {
  write('a.txt', 'base\n');
  git('add', '.');
  git('commit', '-m', 'base');
  write('a.txt', 'index\n');
  git('add', 'a.txt');
  write('a.txt', 'worktree\n');
  let snapshot = await state();
  expect(snapshot.staged[0].path).toBe('a.txt');
  expect(snapshot.unstaged[0].path).toBe('a.txt');
  expect(
    (
      await projectGit(root, {
        action: 'diff',
        path: 'a.txt',
        side: 'staged',
        version: snapshot.version,
      })
    ).diff,
  ).toContain('+index');
  expect(
    (
      await projectGit(root, {
        action: 'diff',
        path: 'a.txt',
        side: 'unstaged',
        version: snapshot.version,
      })
    ).diff,
  ).toContain('+worktree');
  const result = await projectGit(root, {
    action: 'commit',
    message: 'index only',
    version: snapshot.version,
  });
  expect(result.commit).toHaveLength(40);
  expect(git('show', 'HEAD:a.txt')).toBe('index\n');
  expect(result.state?.unstaged).toHaveLength(1);
  git('restore', 'a.txt');
  git('mv', 'a.txt', 'renamed.txt');
  snapshot = await state();
  expect(snapshot.staged[0].previousPath).toBe('a.txt');
  snapshot = (
    await projectGit(root, {
      action: 'unstage',
      paths: ['renamed.txt'],
      version: snapshot.version,
    })
  ).state!;
  expect(snapshot.staged).toHaveLength(0);
  expect(snapshot.unstaged.map((file) => file.status)).toContain('D');
});
it('rejects stale snapshots, traversal, symlink escapes and commits with outside staged files', async () => {
  fs.mkdirSync(path.join(root, 'app'));
  write('app/inside.txt', 'inside');
  write('outside.txt', 'outside');
  const old = await state();
  git('add', 'outside.txt');
  await expect(
    projectGit(root, {
      action: 'stage',
      paths: ['app/inside.txt'],
      version: old.version,
    }),
  ).rejects.toThrow('Refresh');
  let scoped = await state(path.join(root, 'app'));
  expect(scoped.outsideStaged).toBe(1);
  expect(scoped.unstaged[0].path).toBe('inside.txt');
  scoped = (
    await projectGit(path.join(root, 'app'), {
      action: 'stage',
      paths: ['inside.txt'],
      version: scoped.version,
    })
  ).state!;
  await expect(
    projectGit(path.join(root, 'app'), {
      action: 'commit',
      message: 'unsafe',
      version: scoped.version,
    }),
  ).rejects.toThrow('outside');
  expect(
    validGitRequest({
      action: 'stage',
      version: old.version,
      paths: ['../outside.txt'],
    }),
  ).toBe(false);
  expect(
    validGitRequest({
      action: 'stage',
      version: old.version,
      paths: ['.git/config'],
    }),
  ).toBe(false);
  expect(
    validGitRequest({
      action: 'commit',
      version: old.version,
      message: 'x\0y',
    }),
  ).toBe(false);
  fs.symlinkSync(path.join(root, 'outside.txt'), path.join(root, 'app/link'));
  scoped = await state(path.join(root, 'app'));
  const preview = await projectGit(path.join(root, 'app'), {
    action: 'diff',
    side: 'unstaged',
    path: 'link',
    version: scoped.version,
  });
  expect(preview.notice).toContain('symbolic');
  let allowed = true;
  await expect(
    projectGit(root, { action: 'status' }, () => {
      if (!allowed) throw new Error('Locked');
      allowed = false;
    }),
  ).rejects.toThrow('Locked');
});
it('pushes to a local bare remote and preserves a successful commit when push fails', async () => {
  const remote = path.join(root, 'remote.git');
  execFileSync('git', ['init', '--bare', remote], { stdio: 'ignore' });
  git('remote', 'add', 'origin', remote);
  write('a.txt', 'one');
  git('add', 'a.txt');
  let snapshot = await state();
  const pushed = await projectGit(root, {
    action: 'commit',
    message: 'first',
    push: true,
    version: snapshot.version,
  });
  expect(pushed.pushed).toBe(true);
  expect(
    execFileSync('git', ['--git-dir', remote, 'rev-parse', 'main'], {
      encoding: 'utf8',
    }).trim(),
  ).toBe(pushed.commit);
  git('remote', 'set-url', 'origin', path.join(root, 'missing.git'));
  write('a.txt', 'two');
  git('add', 'a.txt');
  snapshot = await state();
  const failed = await projectGit(root, {
    action: 'commit',
    message: 'saved',
    push: true,
    version: snapshot.version,
  });
  expect(failed.commit).toHaveLength(40);
  expect(failed.pushError).toBeTruthy();
  expect(failed.pushed).toBe(false);
  expect(git('log', '-1', '--format=%s').trim()).toBe('saved');
});
it('bounds binary and large previews and releases shared event-driven watchers', async () => {
  write('large', 'x'.repeat(300000));
  fs.writeFileSync(path.join(root, 'binary'), Buffer.from([0, 1, 2]));
  const snapshot: ProjectGitState = await state();
  expect(
    (
      await projectGit(root, {
        action: 'diff',
        path: 'large',
        side: 'unstaged',
        version: snapshot.version,
      })
    ).notice,
  ).toContain('large');
  expect(
    (
      await projectGit(root, {
        action: 'diff',
        path: 'binary',
        side: 'unstaged',
        version: snapshot.version,
      })
    ).notice,
  ).toContain('Binary');
  let first = 0;
  let second = 0;
  const off1 = await watchProjectGit(
    root,
    () => {
      first += 1;
    },
    () => {},
  );
  const off2 = await watchProjectGit(
    root,
    () => {
      second += 1;
    },
    () => {},
  );
  write('watched', 'event');
  await new Promise((resolve) => setTimeout(resolve, 450));
  expect(first).toBeGreaterThan(0);
  expect(second).toBeGreaterThan(0);
  off1();
  const count = first;
  write('watched', 'next');
  await new Promise((resolve) => setTimeout(resolve, 450));
  expect(first).toBe(count);
  off2();
});

it('invalidates repeated working-file edits without changing status letters and honors literal folder boundaries', async () => {
  write('app.txt', 'base');
  git('add', '.');
  git('commit', '-m', 'base');
  write('app.txt', 'first edit');
  const first = await state();
  write('app.txt', 'second edit');
  const second = await state();
  expect(first.unstaged).toEqual(second.unstaged);
  expect(first.version).not.toBe(second.version);
  await expect(
    projectGit(root, {
      action: 'diff',
      path: 'app.txt',
      side: 'unstaged',
      version: first.version,
    }),
  ).rejects.toThrow('Refresh');
});

it('uses the correct index and branch for a linked Git worktree', async () => {
  write('a.txt', 'base');
  git('add', '.');
  git('commit', '-m', 'base');
  const worktree = path.join(root, 'linked-worktree');
  git('worktree', 'add', '-b', 'feature', worktree);
  fs.writeFileSync(path.join(worktree, 'a.txt'), 'feature change');
  const snapshot = await state(worktree);
  expect(snapshot.branch).toBe('feature');
  const staged = (
    await projectGit(worktree, {
      action: 'stage',
      paths: ['a.txt'],
      version: snapshot.version,
    })
  ).state!;
  expect(staged.staged[0].path).toBe('a.txt');
  expect(git('diff', '--cached')).toBe('');
  const result = await projectGit(worktree, {
    action: 'commit',
    message: 'feature',
    version: staged.version,
  });
  expect(result.commit).toHaveLength(40);
  expect(git('show', 'main:a.txt')).toBe('base');
  expect(git('show', 'feature:a.txt')).toBe('feature change');
});

it('stages a large folder through stdin without exceeding OS argument limits', async () => {
  const paths = Array.from(
    { length: 1500 },
    (_, index) => `${String(index).padStart(4, '0')}-${'x'.repeat(180)}.txt`,
  );
  paths.forEach((file) => write(file, 'data'));
  const snapshot = await state();
  const result = await projectGit(root, {
    action: 'stage',
    paths,
    version: snapshot.version,
  });
  expect(result.state?.staged).toHaveLength(paths.length);
  expect(result.state?.unstaged).toHaveLength(0);
});
