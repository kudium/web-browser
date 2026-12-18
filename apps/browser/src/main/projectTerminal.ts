/* eslint-disable no-useless-constructor, no-empty-function, global-require */
import { app, BrowserWindow } from 'electron';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { spawn, type ChildProcess } from 'child_process';
import os from 'os';
import type { AIProjectCommand } from './aiProjectCommands';
import type { IPty } from 'node-pty';
import type {
  ProjectTerminalRequest,
  ProjectTerminalState,
  ProjectCommandReceipt,
} from '../browser/developerProject';
import { writePrivateFile } from './privateFile';
import { projectTerminalDirectory } from './projectTerminalDirectory';
import type { WorkspaceTerminal } from '../browser/workspaceManifest';
import { cachedWorkspaceManifest } from './workspaceManifest';

const terminalListeners = new Set<(group: string) => void>();
const instances = new Set<ProjectTerminals>();
const pendingDefinitions = new Map<string, Set<object>>();
export function projectWorkspaceReviewPending(group: string, folder: string) { return pendingDefinitions.has(JSON.stringify([group, folder])); }
export function setProjectTerminalReviewPending(group: string, folder: string, owner: object, pending: boolean) {
  const key = JSON.stringify([group, folder]);
  const owners = pendingDefinitions.get(key) || new Set<object>();
  if (pending) owners.add(owner); else owners.delete(owner);
  if (owners.size) pendingDefinitions.set(key, owners); else pendingDefinitions.delete(key);
}
export function releaseAIProjectCommands(owner: string) {
  instances.forEach((terminals) => terminals.releaseOwner(owner));
}
export function onProjectTerminalsChanged(listener: (group: string) => void) {
  terminalListeners.add(listener);
  return () => {
    terminalListeners.delete(listener);
  };
}

type Session = {
  cwd?: string;
  id: string;
  name: string;
  folder: string;
  data: string;
  running: boolean;
  sequence: number;
  restored: boolean;
  pty?: IPty;
  command?: ProjectCommandReceipt;
  commandText?: string;
  controlled?: {
    owner: string;
    child?: ChildProcess;
    timeout?: ReturnType<typeof setTimeout>;
    killTimer?: ReturnType<typeof setTimeout>;
    stdout: string;
    stderr: string;
    bytes: number;
    status: 'running' | 'completed' | 'failed' | 'cancelled' | 'timed_out';
    text: string;
  };
};
type Workspace = {
  folder: string;
  open: boolean;
  height: number;
  selected: string;
  tabs: Session[];
};
const MAX_OUTPUT = 128 * 1024;
const ABSENT_PRUNES = 3;
const MAX_RETAINED_GROUPS = 128;
type DirectoryCheck = {
  pty: IPty;
  timer?: ReturnType<typeof setTimeout>;
  checking: boolean;
  dirty: boolean;
  afterInput: boolean;
  lastCheck: number;
};
export class ProjectTerminals {
  private loadedDefinitions = new Set<string>();
  private absent = new Map<string, number>();
  private groups = new Map<string, Workspace>();

  private hosts = new Set<BrowserWindow>();

  private timer?: ReturnType<typeof setTimeout>;

  private loaded = false;

  private directoryChecks = new Map<Session, DirectoryCheck>();

  constructor(
    host: BrowserWindow,
    private folderFor: (group: string) => string,
    private filename?: string,
    private readDirectory = projectTerminalDirectory,
  ) {
    this.attachHost(host);
    instances.add(this);
  }

  attachHost(host: BrowserWindow) {
    this.hosts.add(host);
  }

  detachHost(host: BrowserWindow) {
    this.hosts.delete(host);
    this.persist();
  }

  private load() {
    if (this.loaded) return;
    this.loaded = true;
    if (!this.filename) return;
    try {
      const saved = JSON.parse(fs.readFileSync(this.filename, 'utf8'));
      if (!Array.isArray(saved)) throw new Error('Invalid terminal settings');
      saved.slice(0, 256).forEach(([group, value]: [string, Workspace]) => {
        if (
          typeof group !== 'string' ||
          !value ||
          typeof value.folder !== 'string' ||
          !Array.isArray(value.tabs)
        )
          return;
        const tabs = value.tabs
          .slice(0, 8)
          .filter(
            (tab) =>
              tab &&
              typeof tab.id === 'string' &&
              typeof tab.name === 'string' &&
              typeof tab.data === 'string',
          )
          .map((tab) => ({
            id: tab.id.slice(0, 100),
            name: tab.name.slice(0, 60),
            data: tab.data.slice(-MAX_OUTPUT),
            folder: value.folder,
            cwd: typeof tab.cwd === 'string' ? tab.cwd : undefined,
            running: false,
            restored: true,
            sequence: 0,
            command:
              tab.command &&
              typeof tab.command.id === 'string' &&
              tab.command.id.length > 0 &&
              tab.command.id.length <= 100 &&
              Number.isFinite(tab.command.startedAt) &&
              ['running', 'completed', 'interrupted'].includes(
                tab.command.status,
              )
                ? {
                    id: tab.command.id,
                    startedAt: tab.command.startedAt,
                    finishedAt: Number.isFinite(tab.command.finishedAt)
                      ? tab.command.finishedAt
                      : undefined,
                    status:
                      tab.command.status === 'running'
                        ? ('interrupted' as const)
                        : tab.command.status,
                    exitCode:
                      tab.command.status === 'completed' &&
                      Number.isInteger(tab.command.exitCode)
                        ? tab.command.exitCode
                        : undefined,
                  }
                : undefined,
          }));
        this.groups.set(group, {
          folder: value.folder,
          tabs,
          open: value.open === true,
          height: Number.isFinite(value.height)
            ? Math.max(96, Math.min(2000, value.height))
            : 220,
          selected: tabs.some((tab) => tab.id === value.selected)
            ? value.selected
            : tabs[0]?.id || '',
        });
      });
    } catch (error) {
      if ((error as { code?: string }).code !== 'ENOENT') {
        this.loaded = false;
        throw new Error('Could not restore terminal settings.');
      }
    }
  }

  private save() {
    this.groups.forEach((_, group) =>
      terminalListeners.forEach((listener) => listener(group)),
    );
    if (!this.filename || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.persist();
    }, 500);
    this.timer.unref();
  }

  private persist() {
    try {
      this.flush();
    } catch {
      this.groups.forEach((workspace, group) =>
        workspace.tabs.forEach((tab) =>
          this.emit(group, tab, {
            error:
              'Could not save terminal settings. Check available disk space.',
          }),
        ),
      );
    }
  }

  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.filename || !this.loaded) return;
    writePrivateFile(
      this.filename,
      JSON.stringify(
        [...this.groups].map(([group, workspace]) => [
          group,
          {
            ...workspace,
            // AI execution output is session-private and must not reappear as a human terminal after restart.
            tabs: workspace.tabs
              .filter((tab) => !tab.controlled)
              .map(({ pty, commandText, ...tab }) => tab),
          },
        ]),
      ),
    );
  }

  private emit(group: string, session: Session, event: object) {
    this.hosts.forEach((host) => {
      if (!host.isDestroyed())
        host.webContents.send('site-developer-terminal-data', {
          group,
          tab: session.id,
          sequence: session.sequence,
          ...event,
        });
    });
  }

  private stop(group: string, session: Session) {
    if (session.controlled?.child) {
      const controlled = session.controlled;
      if (controlled.status === 'running') controlled.status = 'cancelled';
      if (controlled.timeout) clearTimeout(controlled.timeout);
      const child = controlled.child!;
      const kill = (signal: NodeJS.Signals) => {
        try {
          if (process.platform !== 'win32' && child.pid)
            process.kill(-child.pid, signal);
          else child.kill(signal);
        } catch {
          /* Already exited. */
        }
      };
      kill('SIGTERM');
      if (!controlled.killTimer) {
        controlled.killTimer = setTimeout(() => kill('SIGKILL'), 1500);
        controlled.killTimer.unref();
      }
      this.save();
      return;
    }
    const { pty } = session;
    this.cancelDirectoryCheck(session);
    session.pty = undefined;
    session.running = false;
    if (session.command?.status === 'running') {
      session.command.status = 'interrupted';
      session.command.finishedAt = Date.now();
    }
    session.sequence += 1;
    session.data = `${session.data}\r\nTerminal stopped.\r\n`.slice(
      -MAX_OUTPUT,
    );
    this.emit(group, session, { stopped: true });
    try {
      pty?.kill();
    } catch {
      /* Already exited. */
    }
    this.save();
  }

  stopGroup(group: string) {
    this.groups.get(group)?.tabs.forEach((tab) => {
      if (tab.running) this.stop(group, tab);
    });
  }

  invalidate(group: string) {
    const workspace = this.groups.get(group);
    workspace?.tabs.forEach((tab) => {
      if (tab.running) this.stop(group, tab);
    });
    this.groups.delete(group);
    this.absent.delete(group);
    // If the group returns, rebuild its tabs from kudium.workspace.json rather than a lone new shell.
    if (workspace)
      this.loadedDefinitions.delete(JSON.stringify([group, workspace.folder]));
    this.save();
  }

  prune(present?: Set<string>) {
    this.groups.forEach((workspace, group) => {
      try {
        if (this.folderFor(group) !== workspace.folder) {
          this.invalidate(group);
          return;
        }
      } catch {
        this.invalidate(group);
        return;
      }
      if (!present || present.has(group)) {
        this.absent.delete(group);
        return;
      }
      // Layouts briefly omit groups while windows reload or merge; act only on a sustained absence.
      const misses = (this.absent.get(group) || 0) + 1;
      this.absent.set(group, misses);
      // Archived groups keep their tabs, folders and output for when they reopen; only their shells stop.
      if (misses === ABSENT_PRUNES)
        workspace.tabs.forEach((tab) => {
          if (tab.running) this.stop(group, tab);
        });
    });
    // Bound retained state for groups that never return, oldest first.
    for (const group of [...this.groups.keys()]) {
      if (this.groups.size <= MAX_RETAINED_GROUPS) break;
      if ((this.absent.get(group) || 0) >= ABSENT_PRUNES) this.invalidate(group);
    }
  }

  dispose() {
    instances.delete(this);
    this.groups.forEach((workspace, group) =>
      workspace.tabs.forEach((tab) => {
        if (tab.running) this.stop(group, tab);
      }),
    );
    this.persist();
  }

  private cancelDirectoryCheck(session: Session) {
    const check = this.directoryChecks.get(session);
    if (check?.timer) clearTimeout(check.timer);
    this.directoryChecks.delete(session);
  }

  private refreshDirectory(
    group: string,
    session: Session,
    pty: IPty,
    afterInput = false,
  ) {
    let check = this.directoryChecks.get(session);
    if (!check || check.pty !== pty) {
      this.cancelDirectoryCheck(session);
      check = {
        pty,
        checking: false,
        dirty: false,
        afterInput: false,
        lastCheck: 0,
      };
      this.directoryChecks.set(session, check);
    }
    check.dirty = true;
    if (check.checking) return;
    if (check.timer) {
      if (check.afterInput && !afterInput) return;
      clearTimeout(check.timer);
    }
    check.afterInput ||= afterInput;
    const current = check;
    current.timer = setTimeout(
      () => {
        current.timer = undefined;
        if (session.pty !== pty) return;
        current.dirty = false;
        current.afterInput = false;
        current.checking = true;
        current.lastCheck = Date.now();
        const stillCurrent = () =>
          session.pty === pty &&
          this.directoryChecks.get(session) === current &&
          this.folderFor(group) === session.folder;
        void this.readDirectory(pty.pid)
          .then(async (directory) => {
            if (!directory || !stillCurrent()) return undefined;
            const [root, cwd] = await Promise.all([
              fs.promises.realpath(session.folder),
              fs.promises.realpath(directory),
            ]);
            const relative = path.relative(root, cwd);
            if (
              relative === '..' ||
              relative.startsWith(`..${path.sep}`) ||
              path.isAbsolute(relative) ||
              !(await fs.promises.stat(cwd)).isDirectory() ||
              !stillCurrent() ||
              session.cwd === cwd
            )
              return undefined;
            session.cwd = cwd;
            this.save();
            return undefined;
          })
          .catch(() => {
            // Retain the last validated directory when a process or folder disappears.
          })
          .finally(() => {
            current.checking = false;
            if (
              current.dirty &&
              session.pty === pty &&
              this.directoryChecks.get(session) === current
            )
              this.refreshDirectory(group, session, pty);
          });
      },
      Math.max(200, 1000 - (Date.now() - current.lastCheck)),
    );
    current.timer.unref();
  }

  private start(group: string, session: Session, cols: number, rows: number) {
    const count = [...this.groups.values()].reduce(
      (total, value) => total + value.tabs.filter((tab) => tab.running).length,
      0,
    );
    if (count >= 32)
      throw new Error('Stop an unused terminal before opening another.');
    const shellPath =
      process.platform === 'win32'
        ? path.join(
            process.env.SystemRoot || 'C:\\Windows',
            'System32',
            'WindowsPowerShell',
            'v1.0',
            'powershell.exe',
          )
        : process.env.SHELL || '/bin/sh';
    if (
      process.platform !== 'win32' &&
      (!path.isAbsolute(shellPath) || !fs.existsSync(shellPath))
    )
      throw new Error('Your login shell is unavailable.');
    const env: Record<string, string | undefined> = {
      ...process.env,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
    };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.NODE_OPTIONS;
    // npm injects this when launching the dev app; nvm rejects inherited prefixes.
    Object.keys(env).forEach((key) => {
      if (key.toLowerCase() === 'npm_config_prefix') delete env[key];
    });
    let cwd = session.folder;
    if (session.cwd) {
      const root = fs.realpathSync(session.folder);
      try {
        cwd = fs.realpathSync(session.cwd);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        // Keep the restored tab usable if its old subdirectory was deleted.
        session.cwd = undefined;
        cwd = root;
        this.save();
      }
      const relative = path.relative(root, cwd);
      if (
        relative === '..' ||
        relative.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relative) ||
        !fs.statSync(cwd).isDirectory()
      )
        throw new Error('Choose a folder inside the linked project.');
    }
    const interactive = session.commandText === undefined;
    let shellArgs = process.platform === 'win32' ? ['-NoLogo'] : ['-l'];
    if (session.commandText !== undefined)
      shellArgs =
        process.platform === 'win32'
          ? ['-NoLogo', '-NonInteractive', '-Command', session.commandText]
          : // Load interactive startup files too, just like the project terminal.
            // Tools such as Bun and nvm commonly configure PATH in .zshrc/.bashrc.
            ['-l', '-i', '-c', session.commandText];
    const pty = (require('node-pty') as typeof import('node-pty')).spawn(
      shellPath,
      shellArgs,
      { cwd, cols, rows, name: 'xterm-256color', env },
    );
    session.pty = pty;
    session.commandText = undefined;
    session.running = true;
    session.restored = false;
    pty.onData((data) => {
      if (session.pty !== pty) return;
      try {
        if (this.folderFor(group) !== session.folder) {
          this.invalidate(group);
          return;
        }
      } catch {
        this.invalidate(group);
        return;
      }
      session.data = (session.data + data).slice(-MAX_OUTPUT);
      if (interactive) this.refreshDirectory(group, session, pty);
      session.sequence += 1;
      this.emit(group, session, { data });
      this.save();
    });
    pty.onExit(({ exitCode }) => {
      if (session.pty !== pty) return;
      this.cancelDirectoryCheck(session);
      session.running = false;
      session.pty = undefined;
      if (session.command?.status === 'running') {
        session.command.status = 'completed';
        session.command.exitCode = exitCode;
        session.command.finishedAt = Date.now();
      }
      session.sequence += 1;
      session.data =
        `${session.data}\r\nProcess exited (${exitCode}).\r\n`.slice(
          -MAX_OUTPUT,
        );
      this.emit(group, session, { exitCode });
      this.save();
    });
  }

  runCommand(
    group: string,
    name: string,
    command: string,
    directory?: string,
  ): ProjectTerminalState {
    this.request(group, { action: 'list' });
    const workspace = this.groups.get(group)!;
    if (workspace.tabs.length >= 8)
      throw new Error('Each group can have up to eight terminals.');
    let cwd: string | undefined;
    if (directory !== undefined) {
      if (path.isAbsolute(directory))
        throw new Error('Choose a folder inside the project.');
      const root = fs.realpathSync(workspace.folder);
      cwd = fs.realpathSync(path.resolve(root, directory));
      const relative = path.relative(root, cwd);
      if (
        relative === '..' ||
        relative.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relative) ||
        !fs.statSync(cwd).isDirectory()
      )
        throw new Error('Choose a folder inside the project.');
    }
    const session: Session = {
      id: randomUUID(),
      cwd,
      name: name.slice(0, 60),
      folder: workspace.folder,
      data: '',
      running: false,
      sequence: 0,
      restored: false,
      command: { id: randomUUID(), status: 'running', startedAt: Date.now() },
      commandText: command,
    };
    workspace.tabs.push(session);
    workspace.selected = session.id;
    workspace.open = true;
    try {
      this.start(group, session, 80, 24);
    } catch (error) {
      workspace.tabs.pop();
      workspace.selected = workspace.tabs.at(-1)?.id || '';
      throw error;
    }
    this.save();
    return this.request(group, { action: 'list' });
  }

  releaseOwner(owner: string) {
    this.groups.forEach((workspace, group) =>
      workspace.tabs.forEach((tab) => {
        if (tab.controlled?.owner === owner && tab.running)
          this.stop(group, tab);
      }),
    );
  }

  controlledIds(group: string, owner: string) {
    this.request(group, { action: 'list' });
    return this.groups
      .get(group)!
      .tabs.filter((tab) => !tab.controlled || tab.controlled.owner === owner)
      .map((tab) => tab.id);
  }

  controlledResult(group: string, id: string, owner: string) {
    this.request(group, { action: 'list' });
    const tab = this.groups.get(group)!.tabs.find((entry) => entry.id === id);
    if (!tab || (tab.controlled && tab.controlled.owner !== owner))
      throw new Error(
        'Execution is unavailable in this project and AI session.',
      );
    if (!tab.controlled) return undefined;
    return {
      executionId: tab.id,
      status: tab.controlled.status,
      command: tab.controlled.text,
      workingDirectory: tab.cwd || tab.folder,
      stdout: tab.controlled.stdout,
      stderr: tab.controlled.stderr,
      truncated: tab.controlled.bytes > MAX_OUTPUT,
      exitCode: tab.command?.exitCode,
      startedAt: new Date(tab.command!.startedAt).toISOString(),
      finishedAt: tab.command?.finishedAt
        ? new Date(tab.command.finishedAt).toISOString()
        : undefined,
      running: tab.running,
    };
  }

  runControlled(
    group: string,
    command: AIProjectCommand,
    owner: string,
    timeoutMs: number,
  ) {
    this.request(group, { action: 'list' });
    const workspace = this.groups.get(group)!;
    if (
      workspace.tabs.length >= 8 ||
      [...this.groups.values()]
        .flatMap((value) => value.tabs)
        .filter((tab) => tab.running).length >= 32
    )
      throw new Error(
        'Stop and remove an unused terminal before starting another.',
      );
    const root = fs.realpathSync(workspace.folder);
    if (path.isAbsolute(command.directory))
      throw new Error('Command directory must be project-relative.');
    const cwd = fs.realpathSync(path.resolve(root, command.directory));
    const relative = path.relative(root, cwd);
    if (
      relative === '..' ||
      relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative) ||
      !fs.statSync(cwd).isDirectory()
    )
      throw new Error('Command directory escapes the linked project.');
    const search = [
      ...(process.env.PATH || '').split(path.delimiter),
      path.join(os.homedir(), '.bun/bin'),
      path.join(os.homedir(), '.local/share/pnpm'),
      '/opt/homebrew/bin',
      '/usr/local/bin',
      '/usr/bin',
    ];
    const executable = search
      .filter((directory) => path.isAbsolute(directory))
      .map((directory) => path.join(directory, command.executable))
      .find((filename) => {
        try {
          fs.accessSync(filename, fs.constants.X_OK);
          return fs.statSync(filename).isFile();
        } catch {
          return false;
        }
      });
    if (!executable)
      throw new Error(
        `${command.executable} is not installed or available to Kudium. Install it locally before running this project script.`,
      );
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: search.join(path.delimiter),
    };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.NODE_OPTIONS;
    const tab: Session = {
      id: randomUUID(),
      name: command.name.slice(0, 60),
      cwd,
      folder: workspace.folder,
      data: '',
      running: true,
      sequence: 0,
      restored: false,
      command: { id: randomUUID(), status: 'running', startedAt: Date.now() },
      controlled: {
        owner,
        stdout: '',
        stderr: '',
        bytes: 0,
        status: 'running',
        text: command.command,
      },
    };
    const controlled = tab.controlled!;
    const child = spawn(executable, command.args, {
      cwd,
      env,
      shell: false,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    controlled.child = child;
    workspace.tabs.push(tab);
    workspace.selected = tab.id;
    workspace.open = true;
    const output = (key: 'stdout' | 'stderr', data: string) => {
      try {
        if (this.folderFor(group) !== tab.folder) {
          this.invalidate(group);
          return;
        }
      } catch {
        this.invalidate(group);
        return;
      }
      controlled.bytes += Buffer.byteLength(data);
      controlled[key] = (controlled[key] + data).slice(-MAX_OUTPUT / 2);
      tab.data = (tab.data + data).slice(-MAX_OUTPUT);
      tab.sequence += 1;
      this.emit(group, tab, { data });
      this.save();
    };
    child
      .stdout!.setEncoding('utf8')
      .on('data', (data) => output('stdout', data));
    child
      .stderr!.setEncoding('utf8')
      .on('data', (data) => output('stderr', data));
    child.on('error', (error) => {
      output('stderr', error.message);
      controlled.status = 'failed';
    });
    child.on('close', (code) => {
      if (controlled.timeout) clearTimeout(controlled.timeout);
      // Kill descendants even if the package-manager parent exited first.
      if (process.platform !== 'win32' && child.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          /* No remaining children. */
        }
      }
      if (controlled.killTimer) clearTimeout(controlled.killTimer);
      controlled.child = undefined;
      tab.running = false;
      if (controlled.status === 'running')
        controlled.status = code === 0 ? 'completed' : 'failed';
      tab.command!.status = code === null ? 'interrupted' : 'completed';
      tab.command!.exitCode = code === null ? undefined : code;
      tab.command!.finishedAt = Date.now();
      tab.sequence += 1;
      this.emit(group, tab, { exitCode: code ?? undefined });
      this.save();
    });
    controlled.timeout = setTimeout(() => {
      controlled.status = 'timed_out';
      this.stop(group, tab);
    }, timeoutMs);
    controlled.timeout.unref();
    this.save();
    return {
      execution: this.controlledResult(group, tab.id, owner),
      terminal: this.request(group, { action: 'list' }),
    };
  }

  request(
    group: string,
    request: ProjectTerminalRequest,
  ): ProjectTerminalState {
    const folder = this.folderFor(group);
    this.load();
    let workspace = this.groups.get(group);
    if (workspace && workspace.folder !== folder) {
      this.invalidate(group);
      workspace = undefined;
    }
    if (!workspace) {
      workspace = { folder, open: false, height: 220, selected: '', tabs: [] };
      this.groups.set(group, workspace);
    }
    const definitionsKey = JSON.stringify([group, folder]);
    if (!this.loadedDefinitions.has(definitionsKey) && !pendingDefinitions.has(definitionsKey)) {
      this.loadedDefinitions.add(definitionsKey);
      const definitions = cachedWorkspaceManifest(folder)?.terminals;
      if (definitions?.length) this.restoreDefinitions(group, definitions, true);
    }
    const create = () => {
      if (workspace!.tabs.length >= 8)
        throw new Error('Each group can have up to eight terminals.');
      const usedNames = new Set(workspace!.tabs.map((tab) => tab.name));
      let number = 1;
      while (usedNames.has(`Shell ${number}`)) number += 1;
      const session: Session = {
        id: randomUUID(),
        name: `Shell ${number}`,
        folder,
        data: '',
        running: false,
        restored: false,
        sequence: 0,
      };
      workspace!.tabs.push(session);
      workspace!.selected = session.id;
      return session;
    };
    if (request.action === 'show') {
      workspace.open = true;
      if (!workspace.tabs.length) create();
    }
    if (request.action === 'create' || request.action === 'duplicate') {
      const source =
        request.action === 'duplicate'
          ? workspace.tabs.find((tab) => tab.id === request.tab)
          : undefined;
      if (request.action === 'duplicate' && !source)
        throw new Error('Choose a terminal tab.');
      const directory =
        request.action === 'create'
          ? request.cwd
          : path.relative(
              fs.realpathSync(folder),
              source!.cwd || fs.realpathSync(folder),
            ) || '.';
      let cwd: string | undefined;
      if (directory !== undefined) {
        if (path.isAbsolute(directory))
          throw new Error('Choose a folder inside the linked project.');
        const root = fs.realpathSync(folder);
        cwd = fs.realpathSync(path.resolve(root, directory));
        const relative = path.relative(root, cwd);
        if (
          relative === '..' ||
          relative.startsWith(`..${path.sep}`) ||
          path.isAbsolute(relative) ||
          !fs.statSync(cwd).isDirectory()
        )
          throw new Error('Choose a folder inside the linked project.');
      }
      const session = create();
      session.cwd = cwd;
      if (source) {
        const names = new Set(workspace.tabs.map((tab) => tab.name));
        let suffix = ' copy';
        let number = 2;
        while (
          names.has(`${source.name.slice(0, 60 - suffix.length)}${suffix}`)
        )
          suffix = ` copy ${number++}`;
        session.name = `${source.name.slice(0, 60 - suffix.length)}${suffix}`;
        workspace.tabs.pop();
        workspace.tabs.splice(workspace.tabs.indexOf(source) + 1, 0, session);
      } else if (cwd && path.basename(cwd))
        session.name =
          Array.from(path.basename(cwd))
            .map((char) =>
              char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
                ? ' '
                : char,
            )
            .join('')
            .trim()
            .slice(0, 60) || session.name;
      workspace.open = true;
      this.start(group, session, 80, 24);
    }
    if (request.action === 'preferences') {
      if (request.open !== undefined) workspace.open = request.open;
      if (request.height !== undefined) workspace.height = request.height;
    }
    let session = workspace.tabs.find(
      (tab) =>
        tab.id ===
        ('tab' in request && request.action !== 'duplicate'
          ? request.tab || workspace!.selected
          : workspace!.selected),
    );
    if (
      request.action === 'open' &&
      !session &&
      !('tab' in request && request.tab)
    )
      session = create();
    if (
      [
        'open',
        'attach',
        'restart',
        'write',
        'close',
        'remove',
        'clear',
        'select',
        'rename',
      ].includes(request.action) &&
      !session
    )
      throw new Error('Choose a terminal tab.');
    if (session) {
      if (request.action === 'select') workspace.selected = session.id;
      if (request.action === 'rename') session.name = request.name.trim();
      if (request.action === 'close') this.stop(group, session);
      if (request.action === 'remove') {
        if (session.running) this.stop(group, session);
        const index = workspace.tabs.indexOf(session);
        workspace.tabs.splice(index, 1);
        if (workspace.selected === session.id)
          workspace.selected =
            workspace.tabs[Math.min(index, workspace.tabs.length - 1)]?.id ||
            '';
      }
      if (request.action === 'restart') {
        if (session.running) this.stop(group, session);
        session.data = '';
        this.start(group, session, request.cols, request.rows);
      }
      if (
        !session.running &&
        (request.action === 'open' ||
          (request.action === 'attach' && !session.restored && !session.data))
      )
        this.start(group, session, request.cols, request.rows);
      if (request.action === 'write') {
        if (!session.pty) this.start(group, session, 80, 24);
        if (!session.pty) throw new Error('Could not open a terminal shell.');
        session.pty.write(request.data);
        if (/[\r\n]/.test(request.data))
          this.refreshDirectory(group, session, session.pty, true);
      }
      if (request.action === 'clear') {
        session.data = '';
        session.sequence += 1;
        this.emit(group, session, { data: '\x1b[2J\x1b[3J\x1b[H' });
      }
      if (
        ['resize', 'open', 'attach'].includes(request.action) &&
        'cols' in request
      )
        session.pty?.resize(request.cols, request.rows);
    }
    if (!['write', 'resize', 'list', 'attach'].includes(request.action))
      this.save();
    if (
      [
        'preferences',
        'rename',
        'select',
        'remove',
        'show',
        'create',
        'duplicate',
      ].includes(request.action)
    ) {
      try {
        this.flush();
      } catch {
        throw new Error(
          'Could not save terminal settings. Check available disk space.',
        );
      }
    }
    return {
      ...(session?.command ? { command: { ...session.command } } : {}),
      data: ['open', 'attach', 'restart', 'read'].includes(request.action)
        ? session?.data || ''
        : '',
      running: session?.running || false,
      sequence: session?.sequence || 0,
      tabs: workspace.tabs.map((tab) => ({
        id: tab.id,
        name: tab.name,
        running: tab.running,
        restored: tab.restored,
        cwd: (() => {
          const relative = path.relative(folder, tab.cwd || folder);
          return relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) ? '.' : relative.split(path.sep).join('/') || '.';
        })(),
        ...(tab.command ? { command: { ...tab.command } } : {}),
      })),
      selected: workspace.selected,
      open: workspace.open,
      height: workspace.height,
    };
  }

  definitions(group: string): WorkspaceTerminal[] | undefined {
    this.load();
    const workspace = this.groups.get(group);
    if (!workspace || workspace.folder !== this.folderFor(group))
      return undefined;
    return workspace.tabs.map((tab) => {
      const relative = path.relative(
        workspace.folder,
        tab.cwd || workspace.folder,
      );
      const safe =
        relative !== '..' &&
        !relative.startsWith(`..${path.sep}`) &&
        !path.isAbsolute(relative);
      return {
        name: tab.name,
        cwd: safe ? relative.split(path.sep).join('/') || '.' : '.',
      };
    });
  }

  /** Restore tab definitions only; attaching an interactive shell remains a user action. */
  restoreDefinitions(group: string, definitions: WorkspaceTerminal[], missingOnly = false) {
    if (!definitions.length) return;
    this.loadedDefinitions.add(JSON.stringify([group, this.folderFor(group)]));
    this.request(group, { action: 'list' });
    const workspace = this.groups.get(group)!;
    const root = fs.realpathSync(workspace.folder);
    const before = JSON.stringify(workspace.tabs.map(tab => [tab.id, tab.name, tab.cwd, tab.restored]));
    const matched = new Set<Session>();
    for (const definition of definitions) {
      const existing = workspace.tabs.find(
        (tab) => tab.name === definition.name && !matched.has(tab),
      );
      if (existing) {
        matched.add(existing);
        if (existing.running || missingOnly) continue;
      } else if (workspace.tabs.length >= 8) continue;
      let cwd = root;
      try {
        const target = fs.realpathSync(
          path.resolve(root, definition.cwd || '.'),
        );
        const relative = path.relative(root, target);
        if (
          relative !== '..' &&
          !relative.startsWith(`..${path.sep}`) &&
          !path.isAbsolute(relative) &&
          fs.statSync(target).isDirectory()
        )
          cwd = target;
      } catch {
        /* Deleted directories restore at the project root. */
      }
      if (existing) {
        existing.cwd = cwd;
        existing.restored = true;
        continue;
      }
      const tab: Session = {
        id: randomUUID(),
        name: definition.name,
        folder: workspace.folder,
        cwd,
        data: '',
        running: false,
        restored: true,
        sequence: 0,
      };
      workspace.tabs.push(tab);
      matched.add(tab);
      if (!workspace.selected) workspace.selected = tab.id;
    }
    if (before !== JSON.stringify(workspace.tabs.map(tab => [tab.id, tab.name, tab.cwd, tab.restored]))) {
      this.save();
      this.hosts.forEach(host => { if (!host.isDestroyed()) host.webContents.send('site-developer-terminal-data', { group, definitionsChanged: true, sequence: 0 }); });
    }
  }
}

let shared: ProjectTerminals | undefined;
/** Permanent group deletion: stop shells and erase retained tabs and output. */
export function forgetProjectTerminals(group: string) {
  shared?.invalidate(group);
  shared?.flush();
}
export function projectTerminalDefinitions(group: string) {
  return shared?.definitions(group);
}
export function sharedProjectTerminals(
  host: BrowserWindow,
  folderFor: (group: string) => string,
) {
  if (!shared) {
    shared = new ProjectTerminals(
      host,
      folderFor,
      path.join(app.getPath('userData'), 'developer-terminals.json'),
    );
    app.on('before-quit', () => shared?.dispose());
  } else shared.attachHost(host);
  return shared;
}

export function validTerminalRequest(
  value: unknown,
): value is ProjectTerminalRequest {
  if (!value || typeof value !== 'object') return false;
  const request = value as ProjectTerminalRequest;
  if (
    'tab' in request &&
    request.tab !== undefined &&
    (typeof request.tab !== 'string' ||
      !request.tab ||
      request.tab.length > 100)
  )
    return false;
  if (request.action === 'create')
    return (
      request.cwd === undefined ||
      (typeof request.cwd === 'string' &&
        request.cwd.length <= 4096 &&
        !request.cwd.includes('\0'))
    );
  if (
    ['list', 'show', 'create', 'close', 'remove', 'clear'].includes(
      request.action,
    )
  )
    return true;
  if (
    request.action === 'select' ||
    request.action === 'read' ||
    request.action === 'duplicate'
  )
    return typeof request.tab === 'string';
  if (request.action === 'rename')
    return (
      typeof request.tab === 'string' &&
      typeof request.name === 'string' &&
      !!request.name.trim() &&
      request.name.length <= 60 &&
      !Array.from(request.name).some(
        (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
      )
    );
  if (request.action === 'preferences')
    return (
      (request.open === undefined || typeof request.open === 'boolean') &&
      (request.height === undefined ||
        (Number.isFinite(request.height) &&
          request.height >= 96 &&
          request.height <= 2000))
    );
  if (request.action === 'write')
    return typeof request.data === 'string' && request.data.length <= 64 * 1024;
  if (
    request.action === 'open' ||
    request.action === 'attach' ||
    request.action === 'restart' ||
    request.action === 'resize'
  )
    return (
      Number.isInteger(request.cols) &&
      Number.isInteger(request.rows) &&
      request.cols >= 2 &&
      request.cols <= 500 &&
      request.rows >= 1 &&
      request.rows <= 200
    );
  return false;
}
