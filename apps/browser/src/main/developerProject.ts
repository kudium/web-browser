import { isManagedFolder } from './kudiumWorkspace';
import { app, BrowserWindow, dialog, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { projectFolderAccessNotice } from '../browser/developerProject';
import type {
  DeveloperProject,
  ProjectAction,
} from '../browser/developerProject';
import {
  updateBrowserProjectContext,
  BrowserProjectGroup,
} from './browserProjectContext';
import { writePrivateFile } from './privateFile';
import { openProjectEditor } from './projectEditors';
import { openSystemTerminal } from './projectSystemTerminal';

import { getBrowserPreferences } from './preferences';
import { WORKSPACE_MANIFEST_FILE } from '../browser/workspaceManifest';
import { cachedWorkspaceManifest, readWorkspaceManifest, WorkspaceManifestError } from './workspaceManifest';
import { knowledgePath, PROJECT_KNOWLEDGE_FILE } from './projectKnowledge';
import { cachedProjectRepositories } from './projectGit';
import { restoreMissingProjectScripts } from './projectScripts';
import { projectWorkspaceReviewPending } from './projectTerminal';

const projectListeners = new Set<(key: string) => void>();
export function onProjectChanged(listener: (key: string) => void) {
  projectListeners.add(listener);
  return () => {
    projectListeners.delete(listener);
  };
}
function notifyProjectChanged(key: string) {
  projectListeners.forEach((listener) => listener(key));
}
type ProjectLink = NonNullable<DeveloperProject['links']>[number];
const remoteCache = new Map<string, { time: number; url?: string }>();

async function projectLinks(
  folder: string,
  repository: string | undefined,
  check: () => void,
  refreshId?: string,
) {
  const links: ProjectLink[] = [];
  const manifest = cachedWorkspaceManifest(folder);
  for (const [relative, label] of [
    [WORKSPACE_MANIFEST_FILE, WORKSPACE_MANIFEST_FILE],
    [
      manifest?.project?.knowledge || PROJECT_KNOWLEDGE_FILE,
      'Project knowledge',
    ],
  ]) {
    try {
      const file =
        relative === WORKSPACE_MANIFEST_FILE
          ? path.join(folder, relative)
          : knowledgePath(folder, relative);
      if (fs.lstatSync(file).isFile())
        links.push({ id: `file:${relative}`, label, path: relative });
    } catch {
      /* Missing or unsafe files are not navigation targets. */
    }
  }
  if (repository)
    links.push({
      id: 'repository',
      label:
        new URL(repository).hostname === 'github.com'
          ? 'GitHub repository'
          : 'Repository',
      url: repository,
    });
  const roots = cachedProjectRepositories(folder)
    .filter((root) => root.path)
    .sort(
      (a, b) =>
        Number(`repository:${b.path}` === refreshId) -
        Number(`repository:${a.path}` === refreshId),
    );
  const found: ProjectLink[] = [];
  const controller = new AbortController();
  // Bound remote metadata work independently of discovery. No menu-time scans,
  // authentication or network calls, even for large multi-repository folders.
  const timer = setTimeout(() => controller.abort(), 1500);
  let cursor = 0;
  try {
    await Promise.all(
      Array.from({ length: Math.min(4, roots.length) }, async () => {
        while (cursor < roots.length && !controller.signal.aborted) {
          const root = roots[cursor++];
          check();
          try {
            const target = await fs.promises.realpath(
              path.resolve(folder, root.path),
            );
            const relative = path.relative(folder, target);
            if (
              !relative ||
              relative.startsWith(`..${path.sep}`) ||
              relative === '..' ||
              path.isAbsolute(relative)
            )
              continue;
            const marker = await fs.promises.lstat(path.join(target, '.git'));
            if (!marker.isDirectory() && !marker.isFile()) continue;
            const id = `repository:${root.path}`;
            let cached = remoteCache.get(target);
            if (
              id === refreshId ||
              !cached ||
              Date.now() - cached.time > 30000
            ) {
              const result = await run(
                'git',
                [
                  '-C',
                  target,
                  'config',
                  '--local',
                  '--no-includes',
                  '--get',
                  'remote.origin.url',
                ],
                { timeout: 1500, maxBuffer: 8192, signal: controller.signal },
              );
              check();
              cached = { time: Date.now(), url: repositoryURL(result.stdout) };
              if (remoteCache.size >= 256)
                remoteCache.delete(remoteCache.keys().next().value!);
              remoteCache.set(target, cached);
            }
            if (cached.url)
              found.push({ id, label: root.path, url: cached.url });
          } catch {
            /* Optional remote metadata cannot block the project tools. */
          }
        }
      }),
    );
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  check();
  return [...links, ...found.sort((a, b) => a.label.localeCompare(b.label))];
}
const run = promisify(execFile);
const filename = () =>
  path.join(app.getPath('userData'), 'developer-projects.json');
function read(): Record<string, string> {
  try {
    const value = JSON.parse(fs.readFileSync(filename(), 'utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value))
      return Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] =>
            typeof entry[1] === 'string' && path.isAbsolute(entry[1]),
        ),
      );
  } catch (error) {
    if ((error as { code?: string }).code !== 'ENOENT')
      throw new Error('Could not read linked projects.');
  }
  return {};
}
export function linkedProjectFolder(key: string) {
  return read()[key];
}
export function linkedProjectFolders() { return read(); }
export function linkProjectFolder(
  key: string,
  folder: string,
  group: BrowserProjectGroup,
) {
  const previous = read()[key];
  const next = { ...read(), [key]: folder };
  if (getBrowserPreferences().writeBrowserInstructions) {
    try {
      updateBrowserProjectContext(folder, key, group);
    } catch (error) {
      if (
        !['EPERM', 'EACCES'].includes(
          (error as NodeJS.ErrnoException).code || '',
        )
      )
        throw error;
    }
  }
  if (previous && previous !== folder && fs.existsSync(previous)) {
    try {
      updateBrowserProjectContext(previous, key, null);
    } catch (error) {
      if (
        !['EPERM', 'EACCES'].includes(
          (error as NodeJS.ErrnoException).code || '',
        )
      )
        throw error;
    }
  }
  writePrivateFile(filename(), JSON.stringify(next));
  notifyProjectChanged(key);
}
export function repositoryURL(remote: string): string | undefined {
  try {
    const value = remote.trim().replace(/^git@([^:]+):(.+)$/, 'https://$1/$2');
    const url = new URL(
      value.replace(/^ssh:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\//, 'https://$1/'),
    );
    if (!['https:', 'http:'].includes(url.protocol)) return undefined;
    url.username = '';
    url.password = '';
    url.port = '';
    url.search = '';
    url.hash = '';
    url.pathname = url.pathname.replace(/\.git\/?$/, '');
    return url.href;
  } catch {
    return undefined;
  }
}
export function projectBreadcrumbs(folder: string, home = app.getPath('home')) {
  let rootHome = home;
  try {
    rootHome = fs.realpathSync(home);
  } catch {
    /* Home may be unavailable. */
  }
  const relative = path.relative(rootHome, folder);
  const atHome =
    relative === '' ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== '..' &&
      !path.isAbsolute(relative));
  const root = atHome ? rootHome : path.parse(folder).root;
  const parts = path.relative(root, folder).split(path.sep).filter(Boolean);
  let current = root;
  return [
    { name: atHome ? '~' : root, path: root },
    ...parts.map((name) => {
      current = path.join(current, name);
      return { name, path: current };
    }),
  ];
}

async function describe(folder: string): Promise<DeveloperProject> {
  let available = false;
  try {
    available = (await fs.promises.stat(folder)).isDirectory();
  } catch {
    /* Folder may have moved. */
  }
  let folderAccessBlocked = false;
  if (available) {
    try {
      const directory = await fs.promises.opendir(folder);
      try {
        await directory.read();
      } finally {
        await directory.close();
      }
    } catch (error) {
      folderAccessBlocked = ['EPERM', 'EACCES'].includes(
        (error as NodeJS.ErrnoException).code || '',
      );
    }
  }
  let repository: string | undefined;
  if (available) {
    try {
      const result = await run(
        'git',
        [
          '-C',
          folder,
          'config',
          '--local',
          '--no-includes',
          '--get',
          'remote.origin.url',
        ],
        { timeout: 3000, maxBuffer: 8192 },
      );
      repository = repositoryURL(result.stdout);
    } catch {
      /* Git is optional. */
    }
  }
  return {
    name: path.basename(folder),
    path: folder,
    available,
    ...(folderAccessBlocked
      ? {
          folderAccessBlocked: true,
          permissionsSettingsAvailable: process.platform === 'darwin',
          instructionsNotice: projectFolderAccessNotice(
            process.platform === 'darwin',
          ),
        }
      : {}),
    repository,
    breadcrumbs: projectBreadcrumbs(folder),
  };
}
export async function projectAction(
  host: BrowserWindow,
  key: string,
  action: ProjectAction,
  ensureAccess: () => void,
  editorId?: string,
  folderPath?: string,
  group?: BrowserProjectGroup,
  beforeLink?: (folder: string) => Promise<BrowserProjectGroup | undefined>,
): Promise<DeveloperProject | null> {
  ensureAccess();
  if (action === 'link' || action === 'choose-folder') {
    const result = folderPath
      ? { canceled: false, filePaths: [folderPath] }
      : await dialog.showOpenDialog(host, {
          title: 'Link project folder',
          buttonLabel: 'Link folder',
          properties: ['openDirectory'],
        });
    ensureAccess();
    if (!result.canceled && result.filePaths[0]) {
      const folder = await fs.promises.realpath(result.filePaths[0]);
      if (!(await fs.promises.stat(folder)).isDirectory())
        throw new Error('Choose a project folder.');
      ensureAccess();
      if (action === 'choose-folder')
        return { name: path.basename(folder), path: folder, available: true };
      const restoredGroup = await beforeLink?.(folder);
      ensureAccess();
      linkProjectFolder(
        key,
        folder,
        restoredGroup || group || { name: path.basename(folder), slug: '' },
      );
    }
  }
  if (action === 'choose-folder') return null;
  if (action === 'unlink') {
    const next = read();
    const previous = next[key];
    if (previous && fs.existsSync(previous)) {
      try {
        updateBrowserProjectContext(previous, key, null);
      } catch (error) {
        if (
          !['EPERM', 'EACCES'].includes(
            (error as NodeJS.ErrnoException).code || '',
          )
        )
          throw error;
      }
    }
    delete next[key];
    writePrivateFile(filename(), JSON.stringify(next));
    notifyProjectChanged(key);
  }
  const folder = read()[key];
  if (!folder) return null;
  const project = await describe(folder);
  if (isManagedFolder(folder)) {
    project.managed = true;
    project.name = 'Kudium Workspace';
  }
  ensureAccess();
  if (project.available && !project.folderAccessBlocked) {
    try { readWorkspaceManifest(folder); }
    catch (error) { project.workspaceError = { message: (error as Error).message, ...(error instanceof WorkspaceManifestError ? { line: error.line, column: error.column } : {}) }; }
  }
  if (
    (action === 'get' || action === 'link') &&
    project.available &&
    !project.folderAccessBlocked &&
    group &&
    getBrowserPreferences().writeBrowserInstructions
  ) {
    try {
      updateBrowserProjectContext(folder, key, group, { preserveGroup: true });
    } catch (reason) {
      const permissionDenied = ['EPERM', 'EACCES'].includes(
        (reason as NodeJS.ErrnoException).code || '',
      );
      if (permissionDenied) {
        project.folderAccessBlocked = true;
        project.permissionsSettingsAvailable = process.platform === 'darwin';
      }
      project.instructionsNotice = permissionDenied
        ? projectFolderAccessNotice(process.platform === 'darwin')
        : 'Project linked. Its AI instruction files could not be updated. Check kudium.workspace.json and AGENTS.md, or turn off Project browser instructions in AI settings.';
    }
  }
  if (action === 'folder-permissions') {
    if (process.platform !== 'darwin')
      throw new Error(
        'Check this folder’s permissions in your system settings.',
      );
    ensureAccess();
    await shell.openExternal(
      'x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders',
    );
    return project;
  }
  if (action === 'get' && project.available && !project.folderAccessBlocked && !projectWorkspaceReviewPending(key, folder)) {
    ensureAccess();
    restoreMissingProjectScripts(key, folder, cachedWorkspaceManifest(folder)?.scripts || []);
  }
  if (project.available && !project.folderAccessBlocked)
    project.links = await projectLinks(
      folder,
      project.repository,
      ensureAccess,
      action === 'open-link' ? editorId : undefined,
    );
  if (['get', 'link', 'unlink'].includes(action)) return project;
  if (!project.available)
    throw new Error(
      'This folder is unavailable. Choose a new folder from the project menu.',
    );
  if (action === 'folder') {
    let target = folder;
    if (folderPath !== undefined) {
      if (!path.isAbsolute(folderPath))
        throw new Error('Choose a project breadcrumb.');
      target = await fs.promises.realpath(folderPath);
      const relative = path.relative(target, folder);
      if (
        relative === '..' ||
        relative.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relative)
      )
        throw new Error('Choose a project breadcrumb.');
      ensureAccess();
    }
    const error = await shell.openPath(target);
    if (error) throw new Error(error);
  } else if (action === 'open-link') {
    const link = project.links?.find((entry) => entry.id === editorId);
    if (!link) throw new Error('This project link is no longer available.');
    ensureAccess();
    if (link.path) await openProjectEditor(path.join(folder, link.path));
    else if (link.url) await shell.openExternal(link.url);
  } else if (action === 'repository') {
    if (!project.repository)
      throw new Error('No web repository was found in this folder.');
    await shell.openExternal(project.repository);
  } else if (action === 'terminal') {
    await openSystemTerminal(folder);
  } else if (action === 'editor') {
    await openProjectEditor(folder, editorId);
  }
  return project;
}
