/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { dialog, shell } from 'electron';
import { projectAction, repositoryURL } from '../main/developerProject';
import { projectGit } from '../main/projectGit';
import { projectScripts } from '../main/projectScripts';

let mockRoot: string;
let mockInstructions = true;
jest.mock('../main/preferences', () => ({
  getBrowserPreferences: () => ({ writeBrowserInstructions: mockInstructions }),
}));
jest.mock('electron', () => ({
  app: { getPath: () => mockRoot },
  dialog: { showOpenDialog: jest.fn() },
  shell: {
    openPath: jest.fn().mockResolvedValue(''),
    openExternal: jest.fn().mockResolvedValue(undefined),
  },
}));
beforeEach(() => {
  mockInstructions = true;
  mockRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudiumbrowser-project-test-'),
  );
});
afterEach(() => {
  fs.rmSync(mockRoot, { recursive: true, force: true });
  jest.clearAllMocks();
});
it('links only the selected group, persists the folder, reads its remote and unlinks without deleting files', async () => {
  const folder = path.join(mockRoot, 'Project with spaces');
  fs.mkdirSync(folder);
  execFileSync('git', ['init', folder]);
  execFileSync('git', [
    '-C',
    folder,
    'remote',
    'add',
    'origin',
    'git@github.com:example/project.git',
  ]);
  (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
    canceled: false,
    filePaths: [folder],
  });
  const host = {} as any;
  const access = jest.fn();
  const linked = await projectAction(host, 'group-a', 'link', access);
  expect(linked).toMatchObject({
    name: 'Project with spaces',
    available: true,
    repository: 'https://github.com/example/project',
  });
  expect(linked?.links).toEqual(expect.arrayContaining([
    { id: 'file:kudium.workspace.json', label: 'kudium.workspace.json', path: 'kudium.workspace.json' },
    { id: 'file:.kudium/project.md', label: 'Project knowledge', path: '.kudium/project.md' },
  ]));
  expect(await projectAction(host, 'group-a', 'get', access)).toEqual(linked);
  expect(await projectAction(host, 'group-b', 'get', access)).toBeNull();
  await projectAction(host, 'group-a', 'repository', access);
  expect(shell.openExternal).toHaveBeenCalledWith(
    'https://github.com/example/project',
  );
  await projectAction(host, 'group-a', 'folder', access);
  expect(shell.openPath).toHaveBeenCalledWith(fs.realpathSync(folder));
  (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
    canceled: true,
    filePaths: [],
  });
  expect(await projectAction(host, 'group-a', 'link', access)).toEqual(linked);
  fs.renameSync(folder, `${folder}-moved`);
  expect(await projectAction(host, 'group-a', 'get', access)).toMatchObject({
    available: false,
  });
  await expect(
    projectAction(host, 'group-a', 'terminal', access),
  ).rejects.toThrow('unavailable');
  expect(await projectAction(host, 'group-a', 'unlink', access)).toBeNull();
  expect(fs.existsSync(`${folder}-moved`)).toBe(true);
});
it('rejects access changes while the folder chooser is open', async () => {
  const access = jest
    .fn()
    .mockImplementationOnce(() => {})
    .mockImplementation(() => {
      throw new Error('Locked');
    });
  (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
    canceled: false,
    filePaths: [mockRoot],
  });
  await expect(
    projectAction({} as any, 'group', 'link', access),
  ).rejects.toThrow('Locked');
  expect(fs.existsSync(path.join(mockRoot, 'developer-projects.json'))).toBe(
    false,
  );
});
it('normalizes SSH and HTTPS remotes and strips credentials, rejecting executable URLs', () => {
  expect(repositoryURL('ssh://git@github.com/example/project.git')).toBe(
    'https://github.com/example/project',
  );
  expect(
    repositoryURL('https://user:secret@example.com/team/project.git'),
  ).toBe('https://example.com/team/project');
  expect(repositoryURL('ext::run-command')).toBeUndefined();
  expect(repositoryURL('file:///tmp/repo')).toBeUndefined();
  // eslint-disable-next-line no-script-url
  expect(repositoryURL('javascript:alert(1)')).toBeUndefined();
});
it('provides home-relative clickable breadcrumbs and only opens real project ancestors', async () => {
  const parent = path.join(mockRoot, 'workspace');
  const folder = path.join(parent, 'example');
  fs.mkdirSync(folder, { recursive: true });
  (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
    canceled: false,
    filePaths: [folder],
  });
  const project = await projectAction({} as any, 'group', 'link', () => {});
  expect(project?.breadcrumbs?.map((crumb) => crumb.name)).toEqual([
    '~',
    'workspace',
    'example',
  ]);
  await projectAction(
    {} as any,
    'group',
    'folder',
    () => {},
    undefined,
    fs.realpathSync(parent),
  );
  expect(shell.openPath).toHaveBeenCalledWith(fs.realpathSync(parent));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'outside-project-'));
  try {
    await expect(
      projectAction({} as any, 'group', 'folder', () => {}, undefined, outside),
    ).rejects.toThrow('breadcrumb');
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

it('moves the browser context when relinking to another folder', async () => {
  const first = path.join(mockRoot, 'first');
  const second = path.join(mockRoot, 'second');
  fs.mkdirSync(first);
  fs.mkdirSync(second);
  const picker = dialog.showOpenDialog as jest.Mock;
  picker.mockResolvedValue({ canceled: false, filePaths: [first] });
  await projectAction(
    {} as any,
    'group',
    'link',
    () => {},
    undefined,
    undefined,
    { name: 'Website', slug: 'website' },
  );
  expect(
    fs.readFileSync(path.join(first, 'kudium.workspace.json'), 'utf8'),
  ).toContain('"slug": "website"');
  expect(fs.readFileSync(path.join(first, 'AGENTS.md'), 'utf8')).toContain(
    'kudium.workspace.json',
  );
  expect(
    JSON.parse(fs.readFileSync(path.join(first, '.mcp.json'), 'utf8'))
      .mcpServers.kudiumbrowser,
  ).toEqual({
    command: 'npx',
    args: ['-y', '@kudiumbrowser/mcp'],
  });
  picker.mockResolvedValue({ canceled: false, filePaths: [second] });
  await projectAction(
    {} as any,
    'group',
    'link',
    () => {},
    undefined,
    undefined,
    { name: 'Website', slug: 'website' },
  );
  expect(fs.existsSync(path.join(first, 'kudium.workspace.json'))).toBe(true);
  expect(fs.existsSync(path.join(first, 'AGENTS.md'))).toBe(false);
  expect(fs.existsSync(path.join(second, 'kudium.workspace.json'))).toBe(true);
  await projectAction({} as any, 'group', 'unlink', () => {});
  expect(fs.existsSync(path.join(second, 'kudium.workspace.json'))).toBe(true);
});

it('links a project without writing instructions when disabled', async () => {
  mockInstructions = false;
  const folder = path.join(mockRoot, 'No instructions');
  fs.mkdirSync(folder);
  await projectAction({} as any, 'group', 'link', () => {}, undefined, folder, {
    name: 'Project',
    slug: 'project',
  });
  expect(fs.existsSync(path.join(folder, 'kudium.workspace.json'))).toBe(false);
  expect(fs.existsSync(path.join(folder, 'AGENTS.md'))).toBe(false);
  expect(fs.existsSync(path.join(folder, '.mcp.json'))).toBe(false);
});

it('retains the saved project when optional instruction refresh is denied', async () => {
  const folder = path.join(mockRoot, 'Downloads');
  fs.mkdirSync(folder);
  const group = { name: 'Website', slug: 'website' };
  await projectAction(
    {} as any,
    'group',
    'link',
    () => {},
    undefined,
    folder,
    group,
  );
  const original = fs.readFileSync;
  const denied = jest
    .spyOn(fs, 'readFileSync')
    .mockImplementation((file, ...args) => {
      if (String(file) === path.join(fs.realpathSync(folder), 'AGENTS.md'))
        throw Object.assign(new Error('EPERM: operation not permitted'), {
          code: 'EPERM',
        });
      return (original as any)(file, ...args);
    });
  try {
    const project = await projectAction(
      {} as any,
      'group',
      'get',
      () => {},
      undefined,
      undefined,
      group,
    );
    expect(project).toMatchObject({
      path: fs.realpathSync(folder),
      available: true,
      instructionsNotice: expect.stringContaining('Folder access is blocked'),
    });
    expect(project?.instructionsNotice).not.toContain('EPERM');
    expect(dialog.showOpenDialog).not.toHaveBeenCalled();
  } finally {
    denied.mockRestore();
  }
});

it('detects a macOS directory denial even when the folder still exists, and recovers on retry', async () => {
  const folder = path.join(mockRoot, 'Downloads');
  fs.mkdirSync(folder);
  await projectAction(
    {} as any,
    'permissions',
    'link',
    () => {},
    undefined,
    folder,
  );
  const denied = jest
    .spyOn(fs.promises, 'opendir')
    .mockRejectedValue(
      Object.assign(new Error('operation not permitted'), { code: 'EPERM' }),
    );
  const blocked = await projectAction(
    {} as any,
    'permissions',
    'get',
    () => {},
  );
  expect(blocked).toMatchObject({
    available: true,
    folderAccessBlocked: true,
    instructionsNotice: expect.stringContaining('Folder access is blocked'),
  });
  denied.mockRestore();
  const recovered = await projectAction(
    {} as any,
    'permissions',
    'get',
    () => {},
  );
  expect(recovered?.folderAccessBlocked).toBeUndefined();
  expect(recovered?.instructionsNotice).toBeUndefined();
});

it('keeps a readable linked project when only optional instruction access is denied', async () => {
  const folder = path.join(mockRoot, 'Read only instructions');
  fs.mkdirSync(folder);
  const original = fs.readFileSync;
  const denied = jest
    .spyOn(fs, 'readFileSync')
    .mockImplementation((file, ...args) => {
      if (String(file) === path.join(fs.realpathSync(folder), 'AGENTS.md'))
        throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
      return (original as any)(file, ...args);
    });
  try {
    fs.writeFileSync(path.join(folder, 'AGENTS.md'), 'Instructions');
    const linked = await projectAction(
      {} as any,
      'optional',
      'link',
      () => {},
      undefined,
      folder,
      { name: 'Project', slug: 'project' },
    );
    expect(linked).toMatchObject({
      path: fs.realpathSync(folder),
      available: true,
      folderAccessBlocked: true,
    });
    expect(
      JSON.parse(
        original(path.join(mockRoot, 'developer-projects.json'), 'utf8'),
      ).optional,
    ).toBe(fs.realpathSync(folder));
  } finally {
    denied.mockRestore();
  }
});

it('can relink away from a denied old folder and unlink without losing the new selection', async () => {
  const old = path.join(mockRoot, 'old');
  const next = path.join(mockRoot, 'next');
  fs.mkdirSync(old);
  fs.mkdirSync(next);
  await projectAction({} as any, 'move', 'link', () => {}, undefined, old);
  const original = fs.readFileSync;
  const denied = jest
    .spyOn(fs, 'readFileSync')
    .mockImplementation((file, ...args) => {
      if (String(file).startsWith(fs.realpathSync(old) + '/'))
        throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
      return (original as any)(file, ...args);
    });
  try {
    expect(
      await projectAction({} as any, 'move', 'link', () => {}, undefined, next),
    ).toMatchObject({ path: fs.realpathSync(next) });
    expect(
      await projectAction({} as any, 'move', 'unlink', () => {}),
    ).toBeNull();
  } finally {
    denied.mockRestore();
  }
});

it('includes discovered repository URLs and revalidates a selected remote without starting another search', async () => {
  const folder = path.join(mockRoot, 'Workspace');
  const nested = path.join(folder, 'services/api');
  fs.mkdirSync(nested, { recursive: true });
  execFileSync('git', ['init', nested], { stdio: 'ignore' });
  execFileSync('git', ['-C', nested, 'remote', 'add', 'origin', 'git@github.com:example/api.git']);
  await projectAction({} as any, 'nested', 'link', () => {}, undefined, folder);
  expect((await projectAction({} as any, 'nested', 'get', () => {}))?.links).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: 'repository:services/api' })]));
  await projectGit(folder, { action: 'repositories' });
  const described = await projectAction({} as any, 'nested', 'get', () => {});
  expect(described?.links).toContainEqual({ id: 'repository:services/api', label: 'services/api', url: 'https://github.com/example/api' });
  execFileSync('git', ['-C', nested, 'remote', 'set-url', 'origin', 'https://user:secret@gitlab.com/example/api.git']);
  await projectAction({} as any, 'nested', 'open-link', () => {}, 'repository:services/api');
  expect(shell.openExternal).toHaveBeenLastCalledWith('https://gitlab.com/example/api');
  execFileSync('git', ['-C', nested, 'remote', 'set-url', 'origin', 'javascript:alert(1)']);
  await expect(projectAction({} as any, 'nested', 'open-link', () => {}, 'repository:services/api')).rejects.toThrow('no longer available');
});

it('uses custom knowledge paths and excludes missing or symlinked files', async () => {
  const folder = path.join(mockRoot, 'Knowledge');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'PROJECT.md'), '# Project facts');
  fs.writeFileSync(path.join(folder, 'kudium.workspace.json'), JSON.stringify({ version: 1, project: { knowledge: 'PROJECT.md' } }));
  mockInstructions = false;
  const linked = await projectAction({} as any, 'knowledge', 'link', () => {}, undefined, folder);
  expect(linked?.links).toContainEqual({ id: 'file:PROJECT.md', label: 'Project knowledge', path: 'PROJECT.md' });
  fs.unlinkSync(path.join(folder, 'PROJECT.md'));
  fs.symlinkSync(path.join(mockRoot, 'private.md'), path.join(folder, 'PROJECT.md'));
  fs.writeFileSync(path.join(mockRoot, 'private.md'), '# Outside');
  const changed = await projectAction({} as any, 'knowledge', 'get', () => {});
  expect(changed?.links?.some(link => link.path === 'PROJECT.md')).toBe(false);
});

it('loads JSON scripts when opening an already-linked project without executing them', async () => {
  const folder = path.join(mockRoot, 'Already linked');
  fs.mkdirSync(folder);
  const marker = path.join(folder, 'must-not-run');
  fs.writeFileSync(path.join(folder, 'kudium.workspace.json'), JSON.stringify({ version: 1, scripts: [
    { id: 'browser', name: 'dev:browser', command: 'npm run dev:browser' },
    { id: 'web', name: 'dev:web', command: `touch ${marker}` },
  ] }));
  fs.writeFileSync(path.join(mockRoot, 'developer-projects.json'), JSON.stringify({ linked: folder }));
  await projectAction({} as any, 'linked', 'get', () => {});
  const scripts = projectScripts('linked', folder, { action: 'list' });
  expect(scripts.map(script => script.name)).toEqual(['dev:browser', 'dev:web']);
  expect(fs.existsSync(marker)).toBe(false);
  await projectAction({} as any, 'linked', 'get', () => {});
  expect(projectScripts('linked', folder, { action: 'list' })).toEqual(scripts);
});
