/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import {
  projectGit,
  projectGitEnvironment,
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
it('includes all unchanged content around separate staged and unstaged changes', async () => {
  const original = Array.from({ length: 120 }, (_, i) => `line ${i + 1}`);
  write('context.txt', `${original.join('\n')}\n`);
  git('add', '.');
  git('commit', '-m', 'Initial context');
  const staged = [...original];
  staged[39] = 'staged change';
  write('context.txt', `${staged.join('\n')}\n`);
  git('add', 'context.txt');
  const working = [...staged];
  working[79] = 'working change';
  write('context.txt', `${working.join('\n')}\n`);
  const snapshot = await state();
  for (const side of ['staged', 'unstaged'] as const) {
    const result = await projectGit(root, {
      action: 'diff',
      side,
      path: 'context.txt',
      version: snapshot.version,
    });
    expect(result.diff).toContain('\n line 1\n');
    expect(result.diff).toContain('\n line 60\n');
    expect(result.diff).toContain('\n line 120\n');
    expect(result.diff).toContain(
      side === 'staged' ? '+staged change' : '+working change',
    );
    expect(result.diff).not.toContain(
      side === 'staged' ? 'working change' : '+staged change',
    );
  }
});
it('reports full-context previews exceeding the inline line limit without truncating them', async () => {
  const lines = Array.from({ length: 4100 }, (_, i) => `line ${i}`);
  write('large.txt', `${lines.join('\n')}\n`);
  git('add', '.');
  git('commit', '-m', 'Initial large file');
  lines[2000] = 'changed';
  write('large.txt', `${lines.join('\n')}\n`);
  const result = await projectGit(root, {
    action: 'diff',
    side: 'unstaged',
    path: 'large.txt',
    version: (await state()).version,
  });
  expect(result.diff).toBeUndefined();
  expect(result.notice).toContain('too large');
});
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
it('previews only the reviewed file without repeating whole-repository status, and rejects changed file/index/HEAD', async () => {
  write('fast.txt', 'before\n');
  for (let i = 0; i < 20; i += 1) write(`other-${i}.txt`, 'before\n');
  git('add', '.');
  git('commit', '-m', 'feat: initial');
  write('fast.txt', 'after\n');
  for (let i = 0; i < 20; i += 1) write(`other-${i}.txt`, 'after\n');
  const reviewed = await state();
  const reads = jest.spyOn(fs.promises, 'lstat');
  const result = await projectGit(root, {
    action: 'diff',
    side: 'unstaged',
    path: 'fast.txt',
    version: reviewed.version,
  });
  expect(result.diff).toContain('+after');
  // The preview probes its index and target, without statting every changed file.
  expect(reads.mock.calls.length).toBeLessThan(8);
  reads.mockRestore();
  write('fast.txt', 'newer\n');
  await expect(
    projectGit(root, {
      action: 'diff',
      side: 'unstaged',
      path: 'fast.txt',
      version: reviewed.version,
    }),
  ).rejects.toThrow('Changes have moved');
  const second = await state();
  git('add', '.');
  await expect(
    projectGit(root, {
      action: 'diff',
      side: 'unstaged',
      path: 'fast.txt',
      version: second.version,
    }),
  ).rejects.toThrow('Changes have moved');
  const third = await state();
  git('commit', '-m', 'fix: newer');
  await expect(
    projectGit(root, {
      action: 'diff',
      side: 'staged',
      path: 'fast.txt',
      version: third.version,
    }),
  ).rejects.toThrow('Changes have moved');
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
  let changed = () => {};
  const waitForChange = (ready: () => boolean) =>
    new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Git watcher did not deliver its event')), 2000);
      changed = () => {
        if (ready()) { clearTimeout(timeout); resolve(); }
      };
      changed();
    });
  const off1 = await watchProjectGit(
    root,
    () => {
      first += 1;
      changed();
    },
    () => {},
    '.',
  );
  const off2 = await watchProjectGit(
    root,
    () => {
      second += 1;
      changed();
    },
    () => {},
    '.',
  );
  try {
    const delivered = waitForChange(() => first > 0 && second > 0);
    write('watched', 'event');
    await delivered;
    expect(first).toBeGreaterThan(0);
    expect(second).toBeGreaterThan(0);
    off1();
    const count = first;
    const previous = second;
    const next = waitForChange(() => second > previous);
    write('watched', 'next');
    await next;
    expect(first).toBe(count);
  } finally {
    off1();
    off2();
  }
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
it('discovers independent nested repositories only when the linked folder has no repository', async () => {
  fs.rmSync(path.join(root, '.git'), { recursive: true });
  const init = (relative: string) => {
    const folder = path.join(root, relative);
    fs.mkdirSync(folder, { recursive: true });
    execFileSync('git', ['init', '-b', 'main'], {
      cwd: folder,
      stdio: 'ignore',
    });
    fs.writeFileSync(path.join(folder, 'README.md'), relative);
    return folder;
  };
  init('backend');
  init('apps/frontend');
  init('node_modules/ignored');
  const result = await projectGit(root, { action: 'repositories' });
  expect(result.repositories).toEqual([
    { path: 'backend', name: 'backend' },
    { path: 'apps/frontend', name: 'frontend' },
  ]);
  const first = (
    await projectGit(root, { action: 'status', repository: 'backend' })
  ).state!;
  await projectGit(root, {
    action: 'stage',
    repository: 'backend',
    paths: ['README.md'],
    version: first.version,
  });
  expect(
    (await projectGit(root, { action: 'status', repository: 'backend' })).state!
      .staged,
  ).toHaveLength(1);
  expect(
    (await projectGit(root, { action: 'status', repository: 'apps/frontend' }))
      .state!.staged,
  ).toHaveLength(0);
  const staged = (
    await projectGit(root, { action: 'status', repository: 'backend' })
  ).state!;
  expect(
    (
      await projectGit(root, {
        action: 'diff',
        repository: 'backend',
        side: 'staged',
        path: 'README.md',
        version: staged.version,
      })
    ).diff,
  ).toContain('+backend');
  await expect(
    projectGit(root, {
      action: 'stage',
      repository: 'apps/frontend',
      paths: ['README.md'],
      version: staged.version,
    }),
  ).rejects.toThrow('Changes have moved');
});
it('continues discovery below the root repository and preserves linked-subfolder scope', async () => {
  fs.mkdirSync(path.join(root, 'nested'));
  execFileSync('git', ['init'], {
    cwd: path.join(root, 'nested'),
    stdio: 'ignore',
  });
  expect(
    (await projectGit(root, { action: 'repositories' })).repositories,
  ).toEqual([
    { path: '', name: path.basename(root) },
    { path: 'nested', name: 'nested' },
  ]);
  fs.mkdirSync(path.join(root, 'src'));
  expect(
    (await projectGit(path.join(root, 'src'), { action: 'repositories' }))
      .repositories,
  ).toEqual([{ path: '', name: 'src' }]);
});
it('rejects escaped repository paths and symlinks without discovering outside repositories', async () => {
  const pool = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-git-pool-'));
  try {
    fs.symlinkSync(root, path.join(pool, 'external'));
    expect(
      (await projectGit(pool, { action: 'repositories' })).repositories,
    ).toEqual([]);
    await expect(
      projectGit(pool, { action: 'status', repository: 'external' }),
    ).rejects.toThrow('outside the linked folder');
    expect(validGitRequest({ action: 'status', repository: '../escape' })).toBe(
      false,
    );
    expect(
      validGitRequest({ action: 'repositories', repository: '/tmp' }),
    ).toBe(false);
    fs.mkdirSync(path.join(root, 'src'));
    await expect(
      projectGit(root, { action: 'status', repository: 'src' }),
    ).rejects.toThrow('repository root');
  } finally {
    fs.rmSync(pool, { recursive: true, force: true });
  }
});
it('discovers worktrees with a .git file and rechecks authorization during discovery', async () => {
  write('a.txt', 'initial');
  git('add', '.');
  git('commit', '-m', 'feat: initial');
  const pool = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-git-worktrees-'));
  try {
    git('worktree', 'add', '-b', 'feature', path.join(pool, 'feature'));
    expect(
      (await projectGit(pool, { action: 'repositories' })).repositories,
    ).toEqual([{ path: 'feature', name: 'feature' }]);
    expect(
      (await projectGit(pool, { action: 'status', repository: 'feature' }))
        .state!.branch,
    ).toBe('feature');
    await expect(
      projectGit(pool, { action: 'repositories' }, () => {
        throw new Error('Access revoked');
      }),
    ).rejects.toThrow('Access revoked');
  } finally {
    git('worktree', 'remove', '--force', path.join(pool, 'feature'));
    fs.rmSync(pool, { recursive: true, force: true });
  }
});
it('refreshes discovered roots and never accepts another repository review token', async () => {
  fs.rmSync(path.join(root, '.git'), { recursive: true });
  const init = (name: string) => {
    const dir = path.join(root, name);
    fs.mkdirSync(dir);
    execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
  };
  init('first');
  expect(
    (await projectGit(root, { action: 'repositories' })).repositories,
  ).toHaveLength(1);
  init('second');
  expect(
    (await projectGit(root, { action: 'repositories', refresh: true }))
      .repositories,
  ).toHaveLength(2);
  const first = (
    await projectGit(root, { action: 'status', repository: 'first' })
  ).state!;
  const second = (
    await projectGit(root, { action: 'status', repository: 'second' })
  ).state!;
  expect(first.version).not.toBe(second.version);
  await expect(
    projectGit(root, {
      action: 'push',
      repository: 'second',
      version: first.version,
    }),
  ).rejects.toThrow('Changes have moved');
});
it('bounds deep discovery and ignores late filesystem work after its deadline', async () => {
  fs.rmSync(path.join(root, '.git'), { recursive: true });
  const deep = path.join(
    root,
    ...Array.from({ length: 33 }, (_, i) => `level-${i}`),
  );
  fs.mkdirSync(deep, { recursive: true });
  execFileSync('git', ['init'], { cwd: deep, stdio: 'ignore' });
  expect((await projectGit(root, { action: 'repositories' })).notice).toContain(
    '32 folder levels',
  );
  const read = jest
    .spyOn(fs.promises, 'readdir')
    .mockImplementationOnce(() => new Promise(() => {}) as any);
  try {
    const result = await projectGit(root, {
      action: 'repositories',
      refresh: true,
    });
    expect(result.repositories).toEqual([]);
    expect(result.partial).toBe(true);
    expect(result.notice).toBeUndefined();
  } finally {
    read.mockRestore();
  }
});
it('resumes a paused search without rescanning completed directories or losing known repositories', async () => {
  const nested = path.join(root, 'nested');
  fs.mkdirSync(nested);
  const nestedPath=fs.realpathSync(nested);
  execFileSync('git', ['init'], { cwd: nested, stdio: 'ignore' });
  let clock = 1000;
  const time = jest.spyOn(Date, 'now').mockImplementation(() => clock);
  const original = fs.promises.readdir.bind(fs.promises);
  let delayed = false;
  const read = jest
    .spyOn(fs.promises, 'readdir')
    .mockImplementation(async (directory, options) => {
      const entries = await original(directory as any, options as any);
      if (String(directory) === nestedPath && !delayed) {
        delayed = true;
        clock += 4001;
      }
      return entries as any;
    });
  try {
    const first = await projectGit(root, { action: 'repositories' });
    expect(first.repositories).toEqual([
      { path: '', name: path.basename(root) },
    ]);
    expect(first.notice).toBeUndefined();
    expect(first.partial).toBe(true);
    const complete = await projectGit(root, {
      action: 'repositories',
      refresh: true,
    });
    expect(complete.repositories).toEqual([
      { path: '', name: path.basename(root) },
      { path: 'nested', name: 'nested' },
    ]);
    expect(complete.notice).toBeUndefined();
    expect(
      read.mock.calls.filter(([directory]) => String(directory) === fs.realpathSync(root)),
    ).toHaveLength(1);
    expect(
      read.mock.calls.filter(([directory]) => String(directory) === nestedPath),
    ).toHaveLength(1);
  } finally {
    read.mockRestore();
    time.mockRestore();
  }
});

it('continues a paused search automatically for an active Developer view without a notice', async () => {
  const nested=path.join(root,'nested');
  fs.mkdirSync(nested);execFileSync('git',['init'],{cwd:nested,stdio:'ignore'});
  const nestedPath=fs.realpathSync(nested);
  let clock=1000;
  const time=jest.spyOn(Date,'now').mockImplementation(()=>clock);
  const original=fs.promises.readdir.bind(fs.promises);
  let delayed=false;
  const read=jest.spyOn(fs.promises,'readdir').mockImplementation(async(directory,options)=>{
    const entries=await original(directory as any,options as any);
    if(String(directory)===nestedPath&&!delayed){delayed=true;clock+=4001;}
    return entries as any;
  });
  let stop:(()=>void)|undefined;
  let timer:ReturnType<typeof setTimeout>|undefined;
  try {
    const first=await projectGit(root,{action:'repositories'});
    expect(first.partial).toBe(true);
    expect(first.notice).toBeUndefined();
    let ready!:()=>void;
    const changed=new Promise<void>(resolve=>{ready=resolve;});
    stop=await watchProjectGit(root,ready,()=>{});
    await Promise.race([changed,new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(Error('Background discovery did not notify the view')),1500);})]);
    const complete=await projectGit(root,{action:'repositories'});
    expect(complete.repositories).toEqual([{path:'',name:path.basename(root)},{path:'nested',name:'nested'}]);
    expect(complete.notice).toBeUndefined();
    expect(complete.partial).toBe(false);
    expect(read.mock.calls.filter(([directory])=>String(directory)===fs.realpathSync(root))).toHaveLength(1);
  } finally {stop?.();clearTimeout(timer);read.mockRestore();time.mockRestore();}
});

it('stops background discovery callbacks when the Developer view closes', async () => {
  const nested=path.join(root,'nested');fs.mkdirSync(nested);
  const nestedPath=fs.realpathSync(nested);
  let clock=1000;
  const time=jest.spyOn(Date,'now').mockImplementation(()=>clock);
  const original=fs.promises.readdir.bind(fs.promises);
  let release!:(entries:fs.Dirent[])=>void;
  const read=jest.spyOn(fs.promises,'readdir').mockImplementation((directory,options)=>{
    if(String(directory)===nestedPath){clock+=4001;return new Promise<fs.Dirent[]>(resolve=>{release=resolve;}) as any;}
    return original(directory as any,options as any) as any;
  });
  let stop:(()=>void)|undefined;
  const changed=jest.fn();
  try {
    const first=await projectGit(root,{action:'repositories'});
    expect(first.notice).toBeUndefined();
    stop=await watchProjectGit(root,changed,()=>{});
    stop();release([]);
    await new Promise(resolve=>setTimeout(resolve,250));
    expect(changed).not.toHaveBeenCalled();
    expect(read.mock.calls.filter(([directory])=>String(directory)===nestedPath)).toHaveLength(1);
  } finally {stop?.();release?.([]);read.mockRestore();time.mockRestore();}
});

it('streams an available repository before a slow sibling filesystem read finishes', async () => {
  fs.rmSync(path.join(root, '.git'), { recursive: true });
  const slow = path.join(root, 'a-slow');
  const fast = path.join(root, 'z-repository');
  fs.mkdirSync(slow);
  const slowPath=fs.realpathSync(slow);
  fs.mkdirSync(fast);
  execFileSync('git', ['init', '-b', 'main'], { cwd: fast, stdio: 'ignore' });
  fs.writeFileSync(path.join(fast, 'app.ts'), 'export const ready = true;\n');
  const original = fs.promises.readdir.bind(fs.promises);
  let release!: (entries: fs.Dirent[]) => void;
  const read = jest
    .spyOn(fs.promises, 'readdir')
    .mockImplementation((directory, options) =>
      String(directory) === slowPath
        ? (new Promise<fs.Dirent[]>((resolve) => {
            release = resolve;
          }) as any)
        : (original(directory as any, options as any) as any),
    );
  const progress: ProjectGitState[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const work = projectGit(
      root,
      { action: 'status' },
      () => {},
      undefined,
      (result) => {
        if (
          result.state?.repositories?.some(
            (repo) => repo.path === 'z-repository',
          )
        ) {
          progress.push(result.state);
          release([]);
        }
      },
    );
    const result = await Promise.race([
      work,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error('Available repository was blocked by a slow sibling'),
            ),
          1500,
        );
      }),
    ]);
    expect(progress.length).toBeGreaterThan(0);
    expect(result.state?.repositories).toEqual([
      { path: 'z-repository', name: 'z-repository' },
    ]);
    expect(result.notice).toBeUndefined();
  } finally {
    clearTimeout(timer);
    release?.([]);
    read.mockRestore();
  }
});

it('bounds parallel repository metadata reads and skips generated dependency folders', async () => {
  for (let i = 0; i < 12; i += 1) fs.mkdirSync(path.join(root, `folder-${i}`));
  fs.mkdirSync(path.join(root, '.venv', '.git'), { recursive: true });
  const read = fs.promises.readdir.bind(fs.promises);
  let active = 0;
  let peak = 0;
  const probe = jest
    .spyOn(fs.promises, 'readdir')
    .mockImplementation(async (directory, options) => {
      active += 1;
      peak = Math.max(peak, active);
      try {
        return (await read(directory as any, options as any)) as any;
      } finally {
        active -= 1;
      }
    });
  try {
    const result = await projectGit(root, {
      action: 'repositories',
      refresh: true,
    });
    expect(result.notice).toBeUndefined();
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(8);
    expect(
      probe.mock.calls.some(([directory]) =>
        String(directory).includes('.venv'),
      ),
    ).toBe(false);
    expect(probe.mock.calls.length).toBe(13);
  } finally {
    probe.mockRestore();
  }
});
function workspaceFixture() {
  fs.rmSync(path.join(root, '.git'), { recursive: true });
  for (const name of ['frontend', 'backend']) {
    const dir = path.join(root, name);
    fs.mkdirSync(dir);
    for (const args of [
      ['init', '-b', 'main'],
      ['config', 'user.name', 'Fixture'],
      ['config', 'user.email', 'fixture@example.invalid'],
    ])
      execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
    fs.writeFileSync(
      path.join(dir, 'app.ts'),
      `export const name = '${name}';\n`,
    );
  }
}
it('groups all roots into shared sections and routes staging, diffs and a shared commit correctly', async () => {
  workspaceFixture();
  let snapshot = (await projectGit(root, { action: 'status' })).state!;
  expect(snapshot.repositories).toHaveLength(2);
  expect(snapshot.unstaged.map((file) => file.path)).toEqual([
    'backend/app.ts',
    'frontend/app.ts',
  ]);
  await projectGit(root, {
    action: 'stage',
    paths: snapshot.unstaged.map((file) => file.path),
    version: snapshot.version,
  });
  snapshot = (await projectGit(root, { action: 'status' })).state!;
  expect(snapshot.staged).toHaveLength(2);
  expect(snapshot.head).toBeUndefined();
  const patch = await projectGit(root, {
    action: 'diff',
    path: 'frontend/app.ts',
    side: 'staged',
    version: snapshot.version,
  });
  expect(patch.diff).toContain("+export const name = 'frontend'");
  expect(patch.diff).not.toContain("'backend'");
  await projectGit(root, {
    action: 'unstage',
    paths: ['frontend/app.ts'],
    version: snapshot.version,
  });
  snapshot = (await projectGit(root, { action: 'status' })).state!;
  expect(snapshot.staged.map((file) => file.path)).toEqual(['backend/app.ts']);
  await projectGit(root, {
    action: 'stage',
    paths: ['frontend/app.ts'],
    version: snapshot.version,
  });
  snapshot = (await projectGit(root, { action: 'status' })).state!;
  const result = await projectGit(root, {
    action: 'commit',
    message: 'feat: add applications',
    version: snapshot.version,
  });
  expect(result.notice).toContain('backend, frontend');
  expect(result.state!.staged).toEqual([]);
  for (const name of ['frontend', 'backend'])
    expect(
      execFileSync('git', ['log', '-1', '--format=%s'], {
        cwd: path.join(root, name),
        encoding: 'utf8',
      }).trim(),
    ).toBe('feat: add applications');
}, 15000);
it('generates one message for multiple roots and rejects a stale workspace review', async () => {
  workspaceFixture();
  let snapshot = (await projectGit(root, { action: 'status' })).state!;
  await projectGit(root, {
    action: 'stage',
    paths: snapshot.unstaged.map((file) => file.path),
    version: snapshot.version,
  });
  snapshot = (await projectGit(root, { action: 'status' })).state!;
  const requestText = jest.fn().mockResolvedValue('feat: add applications');
  expect(
    (
      await projectGit(
        root,
        {
          action: 'generate-message',
          requestId: 'workspace',
          version: snapshot.indexVersion!,
        },
        () => {},
        { signal: new AbortController().signal, requestText },
      )
    ).message,
  ).toBe('feat: add applications');
  expect(requestText).toHaveBeenCalledTimes(1);
  expect(requestText.mock.calls[0][1]).toContain('Repository: backend');
  expect(requestText.mock.calls[0][1]).toContain('Repository: frontend');
  fs.writeFileSync(path.join(root, 'backend/app.ts'), 'changed\n');
  await expect(
    projectGit(root, {
      action: 'commit',
      message: 'feat: stale',
      version: snapshot.version,
    }),
  ).rejects.toThrow('Changes have moved');
}, 15000);
it('reports partial commits and retains failed roots for retry without committing untouched roots', async () => {
  workspaceFixture();
  let snapshot = (await projectGit(root, { action: 'status' })).state!;
  await projectGit(root, {
    action: 'stage',
    paths: snapshot.unstaged.map((file) => file.path),
    version: snapshot.version,
  });
  const hook = path.join(root, 'frontend/.git/hooks/pre-commit');
  fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o700 });
  snapshot = (await projectGit(root, { action: 'status' })).state!;
  await expect(
    projectGit(root, {
      action: 'commit',
      message: 'feat: applications',
      version: snapshot.version,
    }),
  ).rejects.toThrow('Completed backend. frontend:');
  snapshot = (await projectGit(root, { action: 'status' })).state!;
  expect(snapshot.staged.map((file) => file.path)).toEqual(['frontend/app.ts']);
  fs.rmSync(hook);
  expect(
    (
      await projectGit(root, {
        action: 'commit',
        message: 'feat: applications',
        version: snapshot.version,
      })
    ).notice,
  ).toBe('Committed frontend.');
  expect(
    execFileSync('git', ['rev-list', '--count', 'HEAD'], {
      cwd: path.join(root, 'backend'),
      encoding: 'utf8',
    }).trim(),
  ).toBe('1');
}, 15000);
it('supports index review tokens and unambiguous Amend in the shared workspace', async () => {
  workspaceFixture();
  let snapshot = (await projectGit(root, { action: 'status' })).state!;
  await projectGit(root, {
    action: 'stage',
    paths: snapshot.unstaged.map((file) => file.path),
    version: snapshot.version,
  });
  snapshot = (await projectGit(root, { action: 'status' })).state!;
  await projectGit(root, {
    action: 'commit',
    message: 'feat: initial apps',
    version: snapshot.indexVersion!,
  });
  fs.writeFileSync(
    path.join(root, 'frontend/app.ts'),
    'export const version = 2;\n',
  );
  snapshot = (await projectGit(root, { action: 'status' })).state!;
  await projectGit(root, {
    action: 'stage',
    paths: ['frontend/app.ts'],
    version: snapshot.version,
  });
  snapshot = (await projectGit(root, { action: 'status' })).state!;
  expect(snapshot.head).toBeTruthy();
  const previous = await projectGit(root, {
    action: 'last-commit',
    version: snapshot.indexVersion!,
  });
  expect(previous.message).toBe('feat: initial apps');
  await projectGit(root, {
    action: 'commit',
    version: snapshot.indexVersion!,
    message: 'feat: amended frontend',
    amend: true,
    head: previous.head,
  });
  expect(
    execFileSync('git', ['log', '-1', '--format=%s'], {
      cwd: path.join(root, 'frontend'),
      encoding: 'utf8',
    }).trim(),
  ).toBe('feat: amended frontend');
  expect(
    execFileSync('git', ['log', '-1', '--format=%s'], {
      cwd: path.join(root, 'backend'),
      encoding: 'utf8',
    }).trim(),
  ).toBe('feat: initial apps');
}, 15000);

it('discovers nested repositories under a root and validates only the reviewed diff owner', async () => {
  write('parent.txt', 'parent');
  const nested = path.join(root, 'apps', 'nested');
  fs.mkdirSync(nested, { recursive: true });
  execFileSync('git', ['init', '-b', 'main'], { cwd: nested, stdio: 'ignore' });
  fs.writeFileSync(path.join(nested, 'child.txt'), 'child');
  const state = (await projectGit(root, { action: 'status', refresh: true }))
    .state!;
  expect(state.repositories?.map((item) => item.path)).toEqual([
    '',
    'apps/nested',
  ]);
  expect(state.unstaged.map((item) => item.path)).toEqual([
    'parent.txt',
    'apps/nested/child.txt',
  ]);
  // An unrelated root changing does not force a complete workspace refresh for a read.
  write('parent.txt', 'changed parent');
  expect(
    (
      await projectGit(root, {
        action: 'diff',
        side: 'unstaged',
        path: 'apps/nested/child.txt',
        version: state.version,
      })
    ).diff,
  ).toContain('+child');
  fs.writeFileSync(path.join(nested, 'child.txt'), 'changed child');
  await expect(
    projectGit(root, {
      action: 'diff',
      side: 'unstaged',
      path: 'apps/nested/child.txt',
      version: state.version,
    }),
  ).rejects.toThrow('Changes have moved');
});

it('invalidates cached ancestor identity when a linked subfolder becomes its own repository', async () => {
  const folder = path.join(root, 'new-root');
  fs.mkdirSync(folder);
  const previous = (await projectGit(folder, { action: 'status' })).state!;
  execFileSync('git', ['init', '-b', 'main'], { cwd: folder, stdio: 'ignore' });
  fs.writeFileSync(path.join(folder, 'local.txt'), 'local');
  const current = (
    await projectGit(folder, { action: 'status', refresh: true })
  ).state!;
  expect(current.version).not.toBe(previous.version);
  expect(current.unstaged.map((item) => item.path)).toEqual(['local.txt']);
  await expect(
    projectGit(folder, {
      action: 'stage',
      paths: ['local.txt'],
      version: previous.version,
    }),
  ).rejects.toThrow('Changes have moved');
});

it('streams the first repository before discovery completes and permits its diff without waiting for the scan', async () => {
  write('a.txt', 'before\n');
  git('add', '.');
  git('commit', '-m', 'feat: initial');
  write('a.txt', 'after\n');
  fs.mkdirSync(path.join(root, 'slow'));
  const read = fs.promises.readdir.bind(fs.promises);
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const spy = jest.spyOn(fs.promises, 'readdir').mockImplementation((async (
    directory: any,
    options: any,
  ) => {
    if (String(directory) === fs.realpathSync(path.join(root, 'slow'))) await gate;
    return read(directory, options);
  }) as any);
  const updates: ProjectGitState[] = [];
  let finished = false;
  const work = projectGit(
    root,
    { action: 'status' },
    () => {},
    undefined,
    (result) => {
      if (result.state) updates.push(result.state);
    },
  ).then((result) => {
    finished = true;
    return result;
  });
  try {
    for (let i = 0; i < 100 && !updates.length; i++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    expect(updates.length).toBeGreaterThan(0);
    expect(finished).toBe(false);
    expect(updates[0].unstaged.some((file) => file.path === 'a.txt')).toBe(
      true,
    );
    const preview = await projectGit(root, {
      action: 'diff',
      path: 'a.txt',
      side: 'unstaged',
      version: updates[0].version,
    });
    expect(preview.diff).toContain('+after');
    expect(finished).toBe(false);
  } finally {
    release();
    spy.mockRestore();
  }
  const result = await work;
  expect(result.state?.unstaged.some((file) => file.path === 'a.txt')).toBe(
    true,
  );
  const moved = await projectGit(root, {
    action: 'stage',
    paths: ['a.txt'],
    version: result.state!.version,
  });
  expect(moved.state?.staged.some((file) => file.path === 'a.txt')).toBe(true);
});

it('preserves repository hook errors and allows a reviewed retry without skipping hooks', async () => {
  write('hook.txt','change\n');
  git('add','hook.txt');
  const hook = path.join(root,'.git/hooks/pre-commit');
  fs.writeFileSync(hook,'#!/bin/sh\necho "Pre-commit check failed: fix lint errors" >&2\nexit 1\n',{mode:0o700});
  let reviewed = await state();
  await expect(projectGit(root,{action:'commit',message:'fix: hook check',version:reviewed.indexVersion!})).rejects.toThrow('Pre-commit check failed: fix lint errors');
  expect(git('diff','--cached','--name-only').trim()).toBe('hook.txt');
  fs.writeFileSync(hook,'#!/bin/sh\necho checked > hook-ran\n',{mode:0o700});
  reviewed = await state();
  const committed = await projectGit(root,{action:'commit',message:'fix: hook check',version:reviewed.indexVersion!});
  expect(committed.commit).toBeTruthy();
  expect(fs.readFileSync(path.join(root,'hook-ran'),'utf8')).toBe('checked\n');
});

it('supplies developer-tool paths to Finder-launched Git while rejecting inherited Git overrides', () => {
  const env = projectGitEnvironment({PATH:'/usr/bin:/bin',GIT_DIR:'/other/repository',GIT_WORK_TREE:'/other',GIT_TERMINAL_PROMPT:'1',EDITOR:'unsafe',CUSTOM_SETTING:'kept'},'/fixture/home');
  if(process.platform !== 'win32') {
    expect(env.PATH.split(path.delimiter)).toEqual(expect.arrayContaining(['/fixture/home/.local/bin','/fixture/home/.bun/bin','/fixture/home/.volta/bin','/opt/homebrew/bin','/usr/local/bin']));
  }
  expect(env).toMatchObject({GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0',GCM_INTERACTIVE:'never',CUSTOM_SETTING:'kept'});
  expect(env).not.toHaveProperty('GIT_DIR');
  expect(env).not.toHaveProperty('GIT_WORK_TREE');
  expect(env).not.toHaveProperty('EDITOR');
});

it('stops an owned commit hook, retains staged files, and permits a safe retry', async () => {
  if(process.platform==='win32') return;
  const {gitOperation} = await import('../main/projectGitOperation');
  write('stop.txt','staged\n');git('add','stop.txt');
  const hook=path.join(root,'.git/hooks/pre-commit');
  fs.writeFileSync(hook,'#!/bin/sh\necho started > stop-started\nsleep 20\n',{mode:0o700});
  const reviewed=await state();
  const controller=new AbortController();
  const work=gitOperation.run({signal:controller.signal},()=>projectGit(root,{action:'commit',message:'feat: stop',version:reviewed.indexVersion!}));
  for(let i=0;i<100&&!fs.existsSync(path.join(root,'stop-started'));i++) await new Promise(resolve=>setTimeout(resolve,20));
  expect(fs.existsSync(path.join(root,'stop-started'))).toBe(true);
  controller.abort();
  const result=await work;
  expect(result.stopped).toBe(true);expect(result.commit).toBeUndefined();
  expect(git('diff','--cached','--name-only').trim()).toBe('stop.txt');
  fs.rmSync(hook);
  expect((await projectGit(root,{action:'commit',message:'feat: retry',version:(await state()).indexVersion!})).commit).toBeTruthy();
},10000);

it('preserves the local commit when stopped during a pre-push hook', async () => {
  if(process.platform==='win32') return;
  const {gitOperation} = await import('../main/projectGitOperation');
  const remote=path.join(root,'remote.git');
  execFileSync('git',['init','--bare',remote],{stdio:'ignore'});
  git('remote','add','origin',remote);
  write('push.txt','staged\n');git('add','push.txt');
  fs.writeFileSync(path.join(root,'.git/hooks/pre-push'),'#!/bin/sh\necho started > push-started\nsleep 20\n',{mode:0o700});
  const controller=new AbortController();
  const phases:string[]=[];
  const reviewed=await state();
  const work=gitOperation.run({signal:controller.signal,onPhase:phase=>phases.push(phase)},()=>projectGit(root,{action:'commit',push:true,message:'feat: saved locally',version:reviewed.indexVersion!}));
  for(let i=0;i<100&&!fs.existsSync(path.join(root,'push-started'));i++) await new Promise(resolve=>setTimeout(resolve,20));
  expect(fs.existsSync(path.join(root,'push-started'))).toBe(true);
  controller.abort();const result=await work;
  expect(result.stopped).toBe(true);expect(result.pushed).toBe(false);
  expect(result.commit).toBe(git('rev-parse','HEAD').trim());
  expect(phases).toEqual(['commit','push']);
  fs.rmSync(path.join(root,'.git/hooks/pre-push'));
  expect((await projectGit(root,{action:'push',version:(await state()).version})).pushed).toBe(true);
},10000);
it('accepts staging and committing from the streamed review whatever depth the repositories sit at', async () => {
  // By name `deep/…` comes before `z`; by depth it comes after.
  for (const folder of ['', 'z', 'deep/er/repository']) {
    const cwd = path.join(root, folder);
    fs.mkdirSync(cwd, { recursive: true });
    const local = (...args: string[]) =>
      execFileSync('git', args, { cwd, stdio: 'ignore' });
    if (folder) local('init', '-b', 'main');
    local('config', 'user.name', 'Fixture');
    local('config', 'user.email', 'fixture@example.invalid');
    fs.writeFileSync(path.join(cwd, 'file.txt'), 'base');
    local('add', 'file.txt');
    local('commit', '-m', 'base');
    fs.writeFileSync(path.join(cwd, 'file.txt'), 'edited');
  }
  const reviewed = await projectGit(root, { action: 'status' }, () => {}, undefined, () => {});
  expect(reviewed.state!.repositories!.map((item) => item.path)).toEqual([
    '',
    'z',
    'deep/er/repository',
  ]);
  const staged = await projectGit(root, {
    action: 'stage',
    paths: ['deep/er/repository/file.txt'],
    version: reviewed.state!.version,
  });
  expect(staged.state!.staged.map((file) => file.path)).toEqual([
    'deep/er/repository/file.txt',
  ]);
  const again = await projectGit(root, { action: 'status' }, () => {}, undefined, () => {});
  const committed = await projectGit(root, {
    action: 'commit',
    message: 'deep',
    version: again.state!.indexVersion!,
  });
  expect(committed.commit).toHaveLength(40);
});
