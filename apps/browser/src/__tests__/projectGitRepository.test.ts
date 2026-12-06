/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { projectGit, validGitRequest } from '../main/projectGit';
let root: string;
const git = (...args: string[]) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
it('validates detail and log identities without allowing renderer paths or URLs', () => {
  expect(validGitRequest({ action: 'pull-request-detail', number: 42 })).toBe(true);
  expect(validGitRequest({ action: 'pull-request-detail', number: -1 })).toBe(false);
  expect(validGitRequest({ action: 'pull-check-log', number: 42, head: 'a'.repeat(40), checkId: 'job-456' })).toBe(true);
  for (const checkId of ['../456', 'job--1', 'https://github.com/other/repo', 'job-9999999999999999']) expect(validGitRequest({ action: 'pull-check-log', number: 42, head: 'a'.repeat(40), checkId })).toBe(false);
  expect(validGitRequest({ action: 'pull-check-log', repository: '../outside', number: 42, head: 'a'.repeat(40), checkId: 'job-456' })).toBe(false);
});
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-repository-'));
  git('init', '-b', 'main');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  fs.writeFileSync(path.join(root, 'a.txt'), 'initial');
  git('add', '.');
  git('commit', '-m', 'Initial');
  git('branch', 'feature/test');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
it('lists local branches and switches only the reviewed clean repository', async () => {
  const listing = await projectGit(root, { action: 'branches' });
  expect(listing.branches).toEqual([
    { name: 'feature/test', current: false },
    { name: 'main', current: true },
  ]);
  await projectGit(root, {
    action: 'switch-branch',
    branch: 'feature/test',
    version: listing.repositoryInfo!.version,
  });
  expect(git('branch', '--show-current').trim()).toBe('feature/test');
  expect(
    (await projectGit(root, { action: 'repository-history' })).history?.[0]
      .subject,
  ).toBe('Initial');
});
it('preserves working and staged content and refuses stale branch choices', async () => {
  const before = await projectGit(root, { action: 'branches' });
  fs.writeFileSync(path.join(root, 'a.txt'), 'draft');
  await expect(
    projectGit(root, {
      action: 'switch-branch',
      branch: 'feature/test',
      version: before.repositoryInfo!.version,
    }),
  ).rejects.toThrow('Changes have moved');
  const dirty = await projectGit(root, { action: 'branches' });
  await expect(
    projectGit(root, {
      action: 'switch-branch',
      branch: 'feature/test',
      version: dirty.repositoryInfo!.version,
    }),
  ).rejects.toThrow('Commit or stash');
  git('add', 'a.txt');
  const staged = await projectGit(root, { action: 'branches' });
  await expect(
    projectGit(root, {
      action: 'switch-branch',
      branch: 'feature/test',
      version: staged.repositoryInfo!.version,
    }),
  ).rejects.toThrow('Commit or stash');
  expect(git('show', ':a.txt')).toBe('draft');
  expect(fs.readFileSync(path.join(root, 'a.txt'), 'utf8')).toBe('draft');
  expect(git('branch', '--show-current').trim()).toBe('main');
});
it('requires the repository root for switching and blocks traversal and option injection', async () => {
  fs.mkdirSync(path.join(root, 'sub'));
  expect((await projectGit(path.join(root, 'sub'), { action: 'repository-history' })).history).toEqual([]);
  const listing = await projectGit(path.join(root, 'sub'), {
    action: 'branches',
  });
  await expect(
    projectGit(path.join(root, 'sub'), {
      action: 'switch-branch',
      branch: 'feature/test',
      version: listing.repositoryInfo!.version,
    }),
  ).rejects.toThrow('repository root');
  expect(
    validGitRequest({ action: 'branches', repository: '../elsewhere' }),
  ).toBe(false);
  expect(
    validGitRequest({
      action: 'switch-branch',
      branch: '--discard-changes',
      version: 'a'.repeat(64),
    }),
  ).toBe(false);
  expect(
    validGitRequest({
      action: 'open-repository-link',
      target: 'pull',
      number: -1,
    }),
  ).toBe(false);
});
it('builds navigation URLs from the authorized remote and rechecks access', async () => {
  git(
    'remote',
    'add',
    'origin',
    'https://user:secret@gitlab.com/team/project.git',
  );
  const result = await projectGit(root, {
    action: 'open-repository-link',
    target: 'pulls',
  });
  expect(result.openUrl).toBe(
    'https://gitlab.com/team/project/-/merge_requests',
  );
  await expect(
    projectGit(root, { action: 'branches' }, () => {
      throw new Error('Group locked');
    }),
  ).rejects.toThrow('Group locked');
});
