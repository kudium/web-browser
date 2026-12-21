import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { app } from 'electron';
import type {
  WorkspaceOptions,
  WorkspaceInfo,
} from '../browser/kudiumWorkspace';

const key = (value: string) =>
  createHash('sha256').update(value).digest('hex').slice(0, 24);
const rootName = 'Kudium Workspace';
const settings = () =>
  path.join(app.getPath('userData'), 'managed-workspace.json');
const invalid = () =>
  new Error(
    'Kudium Workspace is unavailable. Check its folders and permissions.',
  );

// Validate each component before descending. Never adopt a renderer-provided path.
function directory(base: string, parts: string[], create = true) {
  if (create) fs.mkdirSync(base, { recursive: true, mode: 0o700 });
  let current = fs.realpathSync(base);
  for (const part of [rootName, ...parts]) {
    current = path.join(current, part);
    if (create) {
      try {
        fs.mkdirSync(current, { mode: 0o700 });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      }
    }
    const stat = fs.lstatSync(current);
    if (
      !stat.isDirectory() ||
      stat.isSymbolicLink() ||
      (process.getuid && stat.uid !== process.getuid())
    )
      throw invalid();
  }
  return current;
}
const scope = (id: string | null) =>
  id === null ? ['Browser'] : ['Groups', key(id)];
export function workspaceFolder(
  id: string | null,
  section: 'Files' | 'Downloads' | 'Chats',
  base = app.getPath('userData'),
) {
  return directory(base, [...scope(id), section]);
}
export function sharedFolder(base = app.getPath('userData')) {
  return directory(base, ['Shared']);
}
export function chatFolder(
  id: string | null,
  chat: string,
  base = app.getPath('userData'),
) {
  return directory(base, [...scope(id), 'Chats', key(chat)]);
}
export function workspaceLocation() {
  return path.join(app.getPath('userData'), rootName);
}
export function isManagedFolder(folder: string) {
  const base = app.getPath('userData');
  const canonical = fs.existsSync(base) ? fs.realpathSync(base) : base;
  const relative = path.relative(path.join(canonical, rootName), folder);
  return (
    !relative || (!relative.startsWith('..') && !path.isAbsolute(relative))
  );
}

// A persisted download can point only at the legacy root or a managed Downloads directory.
export function managedDownloadDirectory(file: string) {
  const parent = path.dirname(path.dirname(file));
  const base = app.getPath('userData');
  const outside = new Error('This file is outside the AI download workspace.');
  if (!fs.existsSync(base)) throw outside;
  const relative = path.relative(
    path.join(fs.realpathSync(base), rootName),
    parent,
  );
  if (
    !/^(Browser|Groups\/[a-f0-9]{24})\/Downloads$/.test(
      relative.split(path.sep).join('/'),
    )
  )
    throw outside;
  const parts = relative.split(path.sep);
  if (parent !== directory(base, parts, false)) throw invalid();
  return {
    parent,
    files: () => directory(base, [...parts.slice(0, -1), 'Files']),
  };
}

export function workspaceOptions(): WorkspaceOptions {
  let value: Partial<WorkspaceOptions> = {};
  try {
    value = JSON.parse(fs.readFileSync(settings(), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw invalid();
  }
  if (
    !value ||
    typeof value !== 'object' ||
    (value.retentionDays !== undefined &&
      ![1, 7, 30].includes(value.retentionDays)) ||
    (value.groupAccess !== undefined &&
      !['off', 'ask'].includes(value.groupAccess))
  )
    throw invalid();
  return {
    retentionDays: value.retentionDays ?? 7,
    groupAccess: value.groupAccess ?? 'ask',
  };
}
export function changeWorkspaceOptions(patch: Partial<WorkspaceOptions>) {
  if (
    !patch ||
    typeof patch !== 'object' ||
    !Object.keys(patch).length ||
    Object.keys(patch).some(
      (k) => k !== 'retentionDays' && k !== 'groupAccess',
    ) ||
    ('retentionDays' in patch &&
      ![1, 7, 30].includes(
        Number.isInteger(patch.retentionDays) ? patch.retentionDays! : 0,
      )) ||
    ('groupAccess' in patch &&
      patch.groupAccess !== 'ask' &&
      patch.groupAccess !== 'off')
  )
    throw invalid();
  const temp = settings() + '.' + randomUUID();
  fs.writeFileSync(temp, JSON.stringify({ ...workspaceOptions(), ...patch }), {
    mode: 0o600,
    flag: 'wx',
  });
  fs.renameSync(temp, settings());
}
export async function workspaceInfo(
  measure = false,
  groupsById: { id: string; name: string }[] = [],
): Promise<WorkspaceInfo> {
  const labels = new Map(
    groupsById.map((group) => [key(group.id), group.name]),
  );
  const result: WorkspaceInfo = {
    path: workspaceLocation(),
    ...workspaceOptions(),
  };
  if (!measure) return result;
  const root = directory(app.getPath('userData'), []);
  const groups = directory(app.getPath('userData'), ['Groups']);
  const entries = await fs.promises.readdir(groups, { withFileTypes: true });
  let remaining = 50000;
  async function bytes(folder: string): Promise<number> {
    const stat = await fs.promises.lstat(folder);
    if (stat.isSymbolicLink()) return 0;
    if (stat.isFile()) return stat.size;
    if (!stat.isDirectory()) return 0;
    let total = 0;
    for await (const entry of await fs.promises.opendir(folder)) {
      if (--remaining < 0)
        throw new Error(
          'Too many files to measure. Open the workspace in Finder.',
        );
      if (!entry.isSymbolicLink())
        total += await bytes(path.join(folder, entry.name));
    }
    return total;
  }
  result.usage = [];
  for (const name of [
    'Browser',
    'Shared',
    ...entries
      .filter((e) => e.isDirectory() && /^[a-f0-9]{24}$/.test(e.name))
      .map((e) => e.name),
  ]) {
    const group = name !== 'Browser' && name !== 'Shared';
    const folder = path.join(group ? groups : root, name);
    const size = await bytes(folder).catch((error) => {
      if (error.code === 'ENOENT') return 0;
      throw error;
    });
    result.usage.push({
      name: group ? labels.get(name) || 'Group ' + name.slice(0, 8) : name,
      bytes: size,
    });
  }
  return result;
}

// Scratch files belong to a single running task and scope. No persisted path
// can nominate a folder for recursive cleanup.
type Scratch = { folder: string; dev: number; ino: number };
const scratch = new WeakMap<AbortController, Map<string | null, Scratch>>();
export function processingFolder(
  controller: AbortController | undefined,
  id: string | null,
) {
  if (!controller || controller.signal.aborted)
    throw new Error('Temporary files require a running Kudium task.');
  let scopes = scratch.get(controller);
  if (!scopes) {
    scopes = new Map();
    scratch.set(controller, scopes);
  }
  const previous = scopes.get(id);
  if (previous) {
    const stat = fs.lstatSync(previous.folder);
    if (
      !stat.isDirectory() ||
      stat.ino !== previous.ino ||
      stat.dev !== previous.dev
    )
      throw invalid();
    return previous.folder;
  }
  const folder = fs.mkdtempSync(
    path.join(fs.realpathSync(app.getPath('temp')), 'kudium-processing-'),
  );
  const { dev, ino } = fs.lstatSync(folder);
  scopes.set(id, { folder, dev, ino });
  return folder;
}
export async function finishProcessing(controller: AbortController) {
  const scopes = scratch.get(controller);
  if (!scopes) return;
  scratch.delete(controller);
  for (const { folder, ino, dev } of scopes.values()) {
    try {
      const stat = await fs.promises.lstat(folder);
      if (stat.isDirectory() && stat.ino === ino && stat.dev === dev)
        await fs.promises.rm(folder, {
          recursive: true,
          force: true,
          maxRetries: 2,
        });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        console.warn('Could not remove temporary workspace files.');
    }
  }
}

// Only retire an empty chat directory after Undo expires. User files, linked
// projects and third-party project registrations have independent lifetimes.
export function retireEmptyChat(id: string | null, chat: string, base: string) {
  try {
    const folder = directory(base, [...scope(id), 'Chats', key(chat)], false);
    void fs.promises.rmdir(folder).catch(() => {});
  } catch {
    /* This chat never needed a working directory. */
  }
}
