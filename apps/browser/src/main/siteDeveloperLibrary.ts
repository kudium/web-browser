import { workspaceFolder } from './kudiumWorkspace';
import { isPrivateSession } from './privateSessions';
import { randomUUID } from 'crypto';
import { gitOperation } from './projectGitOperation';
import { restoreProjectWorkspace, WorkspaceMutation } from './projectWorkspaceRestore';
import type { ProjectWorkspaceSync } from './projectWorkspaceSync';
import { readWorkspaceManifest, serializeWorkspaceManifest } from './workspaceManifest';
import { workspaceAccess } from './aiWorkspaceAccess';
import {
  app,
  BrowserWindow,
  ipcMain,
  WebContents,
  IpcMainInvokeEvent,
  dialog,
} from 'electron';
import { showBrowserDialog } from './dialogs';
import { fileURLToPath } from 'url';
import fs from 'fs';
import path from 'path';
import type { NativeImage } from 'electron';
import { discoverProjectScripts } from './projectScriptDiscovery';
import { registerSidebarDrop } from './sidebarDrop';
import { registerProjectFolderDrop } from './projectFolderDrop';
import { transferGroup } from './groupTransfer';
import type { IApp } from '../types';
import { newPageTab } from '../utils/tabMetadata';
import type { SiteDeveloperPageSummary } from '../browser/siteDeveloper';
import { groupTabs, loginProfileKey } from '../utils/groups';
import {
  getSiteSettings,
  siteOrigin,
  onSiteSettingsChanged,
} from './siteSettings';
import { developerState, onDeveloperStateChanged } from './siteDeveloper';
import { isGroupLocked, getGroupLocks } from './groupLocks';
import { aiGroupId, aiGroups } from '../browser/aiGroups';
import {
  projectAction,
  linkedProjectFolder,
  onProjectChanged,
} from './developerProject';
import { installedEditors, chooseProjectEditor } from './projectEditors';
import {
  ProjectTerminals,
  sharedProjectTerminals,
  validTerminalRequest,
} from './projectTerminal';
import { projectFiles, validFilesRequest } from './projectFiles';
import { projectGit, validGitRequest, watchProjectGit, gitError } from './projectGit';
import { requestAIText } from './aiTextRequests';
import {
  projectScripts,
  importProjectScripts,
  onProjectScriptsChanged,
  savedProjectScript,
  validScriptRequest,
} from './projectScripts';
import type {
  DeveloperProject,
  ProjectAction,
} from '../browser/developerProject';

export function developerPageSummaries(
  tabs: IApp[],
  source: IApp,
  contents: (id: string) => WebContents | undefined,
  workspace?: { update: WorkspaceMutation; sync: ProjectWorkspaceSync }
): SiteDeveloperPageSummary[] {
  if (isGroupLocked(source))
    throw new Error('Unlock this group to manage its hooks.');
  return groupTabs(tabs, source).map((tab) => {
    const candidate = contents(tab.id);
    const page = candidate && !candidate.isDestroyed() ? candidate : undefined;
    const url = page?.getURL() || tab.url;
    const origin = siteOrigin(url);
    const config = origin
      ? getSiteSettings(loginProfileKey(tab), origin).developer
      : undefined;
    const execution = page && origin ? developerState(page, origin) : undefined;
    return {
      id: tab.id,
      name: tab.customName || tab.name,
      url,
      origin,
      hooks: config
        ? [
            ...(config.actions?.length ||
            [config.before, config.after, config.css].some((code) =>
              code.trim()
            )
              ? [
                  {
                    status: execution?.hookStatuses?.[''] || 'waiting',
                    id: '',
                    name: config.name || 'Default hook',
                    path: '/*',
                    enabled: config.enabled && config.defaultEnabled !== false,
                  },
                ]
              : []),
            ...(config.hooks || []).map((hook) => ({
              status: execution?.hookStatuses?.[hook.id] || 'waiting',
              id: hook.id,
              name: hook.name || 'Untitled hook',
              path: hook.path,
              enabled: config.enabled && hook.enabled,
            })),
          ]
        : [],
      hasHooks:
        !!config &&
        (!!config.actions?.length ||
          !!config.hooks?.length ||
          [
            config.before,
            config.after,
            config.css,
            ...(config.hooks || []).flatMap((hook) => [
              hook.before,
              hook.after,
              hook.css,
            ]),
          ].some((code) => !!code.trim())),
      enabled: config?.enabled || false,
      status: execution?.status || 'waiting',
    };
  });
}
const libraries = new Map<number, (id: string) => SiteDeveloperPageSummary[]>();
const preparedFileDrags = new Map<number, {
  sourceId: string; path: string; folder: string; root: string; file: string;
  icon: NativeImage; at: number; dragging: boolean;
}>();

const projects = new Map<
  number,
  (
    id: string,
    action: ProjectAction,
    editorId?: string,
    folderPath?: string
  ) => Promise<DeveloperProject | null>
>();
const projectLinkers = new Map<number, (folder: string) => void>();
const transfers = new Map<
  number,
  (
    action: unknown,
    id: unknown,
    filePath?: string
  ) => ReturnType<typeof transferGroup>
>();
const gitSubscriptions = new Map<string, { close?: () => void; cancelled: boolean; validate?: () => void }>();
const gitOperations = new Map<string, { requestId: string; controller: AbortController; validate: () => void }>();
const gitGenerations = new Map<string, { requestId: string; controller: AbortController; validate: () => void }>();

const projectHosts = new Map<
  number,
  {
    host: BrowserWindow;
    terminals: ProjectTerminals;
    validateGroup: (group: string) => string;
    groupForSource: (id: string) => string;
    tabs: () => IApp[];
  }
>();
// Resolve names only when measuring storage, from live, unlocked groups.
export function workspaceGroupNames() {
  const names = new Map<string,string>();
  for (const {host,tabs} of projectHosts.values()) {
    if (host.isDestroyed() || isPrivateSession(host.webContents.session)) continue;
    for (const group of aiGroups(tabs().filter(tab => !tab.archived && !isGroupLocked(tab))))
      names.set(group.id,group.name);
  }
  return [...names].map(([id,name])=>({id,name}));
}

export function registerSiteDeveloperLibrary(
  host: BrowserWindow,
  tabs: () => IApp[],
  contents: (id: string) => WebContents | undefined,
  workspace?: { update: WorkspaceMutation; sync: ProjectWorkspaceSync }
) {
  if (!libraries.size)
    ipcMain.handle('group-transfer', (event, action: unknown, id: unknown) => {
      const handler = transfers.get(event.sender.id);
      if (!handler || event.senderFrame !== event.sender.mainFrame)
        throw new Error('Untrusted group transfer.');
      return handler(action, id);
    });
  const offDrop = registerSidebarDrop(host, tabs, (space, file) =>
    transfers.get(host.webContents.id)!('import', space, file)
  );
  let transferring = false;
  transfers.set(host.webContents.id, async (action, id, filePath) => {
    if (transferring)
      throw new Error('Finish the current group transfer first.');
    transferring = true;
    try {
      return await transferGroup(host, tabs, action, id, filePath);
    } finally {
      transferring = false;
    }
  });
  if (!projects.size) {
    const trusted = (event: IpcMainInvokeEvent) => {
      const owner = projectHosts.get(event.sender.id);
      if (!owner || event.senderFrame !== event.sender.mainFrame)
        throw new Error('Untrusted project request.');
      return owner;
    };
    ipcMain.handle('site-developer-git', async (event, id: unknown, request: unknown) => {
      const owner = trusted(event);
      if (typeof id !== 'string' || !id || id.length > 1024 || !validGitRequest(request))
        throw new Error('Invalid Git request.');
      const key = `${event.sender.id}:${id}:${request.repository || ''}`;
      if (request.action === 'stop-operation') {
        const running = gitOperations.get(key);
        if (running?.requestId === request.requestId) running.controller.abort();
        return {};
      }
      if (request.action === 'cancel-generation') {
        const running = gitGenerations.get(key);
        if (running?.requestId === request.requestId) running.controller.abort();
        return {};
      }
      if (request.action === 'watch') {
        const previous = gitSubscriptions.get(key);
        if (previous) { previous.cancelled = true; previous.close?.(); gitSubscriptions.delete(key); }
        if (!request.enabled) return {};
      }
      const group = owner.groupForSource(id);
      const folder = owner.validateGroup(group);
      const ensureAccess = () => {
        if (owner.host.isDestroyed() || event.sender.isDestroyed() || owner.groupForSource(id) !== group || owner.validateGroup(group) !== folder)
          throw new Error('This project changed. Reopen Git.');
      };
      try {
        if (request.action === 'open-repository-link') {
          const result = await projectGit(folder, request, ensureAccess);
          ensureAccess();
          const source = owner.tabs().find(tab => tab.id === id && !tab.archived);
          if (!source) throw new Error('This group is no longer available.');
          if (result.openUrl) owner.host.webContents.send('browser-tab-request', { action: 'create', app: newPageTab(source, result.openUrl, randomUUID()), sourceId: id });
          return {};
        }
        if (request.action === 'discard') {
          const choice = await showBrowserDialog(owner.host,{type:'warning',message:'Discard unstaged changes?',detail:`The working-tree changes in ${request.paths.length} selected file(s) will be replaced by their staged versions. This cannot be undone by Git.`,buttons:['Cancel','Discard changes'],defaultId:0,cancelId:0});
          ensureAccess();
          if (choice.response !== 1) return {};
        }
        if (request.action === 'save-patch') {
          const patch = await projectGit(folder,{...request,action:'diff'},ensureAccess);
          if (!patch.diff || patch.notice) throw new Error(patch.notice || 'No patch to save.');
          const destination = await dialog.showSaveDialog(owner.host,{title:'Save patch',defaultPath:`${path.basename(request.path)}.patch`,filters:[{name:'Patch',extensions:['patch','diff']}]});
          ensureAccess();
          if (destination.canceled || !destination.filePath) return {};
          await fs.promises.writeFile(destination.filePath,patch.diff,{mode:0o600});
          return { notice:'Patch saved.' };
        }
        if (request.action === 'watch') {
          const subscription = { cancelled: false, close: undefined as (() => void) | undefined, validate: ensureAccess };
          gitSubscriptions.set(key, subscription);
          subscription.close = await watchProjectGit(folder, () => {
            try { ensureAccess(); event.sender.send('site-developer-git-changed', id); }
            catch { subscription.cancelled = true; subscription.close?.(); if (gitSubscriptions.get(key) === subscription) gitSubscriptions.delete(key); }
          }, ensureAccess, request.repository);
          if (subscription.cancelled) subscription.close();
          return {};
        }
        if (request.action === 'commit' || request.action === 'push') {
          if (gitOperations.has(key)) throw new Error('Another Git operation is running.');
          const running = {requestId:request.requestId || randomUUID(),controller:new AbortController(),validate:ensureAccess};
          gitOperations.set(key,running);
          try {
            return await gitOperation.run({signal:running.controller.signal,onPhase:phase => {
              ensureAccess(); event.sender.send('site-developer-git-operation',id,running.requestId,phase);
            }}, () => projectGit(folder,request,ensureAccess));
          } finally { if(gitOperations.get(key)===running) gitOperations.delete(key); }
        }
        if (request.action === 'generate-message') {
          if (gitGenerations.has(key)) throw new Error('A commit message is already being generated.');
          const running = { requestId: request.requestId, controller: new AbortController(), validate: ensureAccess };
          gitGenerations.set(key, running);
          try {
            return await projectGit(folder, request, ensureAccess, {
              signal: running.controller.signal,
              requestText: (system, input) => requestAIText(event.sender, { system, input, signal: running.controller.signal }),
            });
          } finally { if (gitGenerations.get(key) === running) gitGenerations.delete(key); }
        }
        return await projectGit(folder, request, ensureAccess, undefined, request.action === 'status' ? result => {
          ensureAccess();
          event.sender.send('site-developer-git-progress', id, result);
        } : undefined);
      } catch (reason) { throw new Error(gitError(reason)); }
    });
    ipcMain.handle('site-developer-file-drop', (event, file: unknown) => {
      const owner = trusted(event);
      const prepared = preparedFileDrags.get(event.sender.id);
      if (!prepared?.dragging || typeof file !== 'string' || file !== prepared.file) return null;
      const group = owner.groupForSource(prepared.sourceId);
      if (owner.validateGroup(group) !== prepared.folder ||
          fs.realpathSync(file) !== prepared.file || !fs.statSync(file).isFile())
        throw new Error('This project changed. Reopen Files.');
      preparedFileDrags.delete(event.sender.id);
      return { sourceId: prepared.sourceId, path: prepared.path };
    });
    ipcMain.handle(
      'site-developer-files',
      async (event, id: unknown, request: unknown) => {
        const owner = trusted(event);
        if (
          typeof id !== 'string' ||
          !id ||
          id.length > 1024 ||
          !validFilesRequest(request)
        )
          throw new Error('Invalid file request.');
        const group = owner.groupForSource(id);
        const folder = owner.validateGroup(group);
        const ensureAccess = () => {
          if (
            owner.host.isDestroyed() ||
            owner.groupForSource(id) !== group ||
            owner.validateGroup(group) !== folder
          )
            throw new Error('This project changed. Reopen Files.');
        };
        const prepared = preparedFileDrags.get(event.sender.id);
        if (request.action === 'drag' && prepared && prepared.sourceId === id &&
            prepared.path === request.path && prepared.folder === folder && Date.now() - prepared.at < 30000) {
          ensureAccess();
          if (fs.realpathSync(folder) !== prepared.root ||
              fs.realpathSync(path.join(folder, request.path)) !== prepared.file ||
              !fs.statSync(prepared.file).isFile())
            throw new Error('This file changed. Refresh the folder.');
          prepared.dragging = true;
          event.sender.startDrag({ file: prepared.file, icon: prepared.icon });
          return { path: request.path };
        }
        const result = await projectFiles(folder, request, ensureAccess);
        if (request.action === 'drag' || request.action === 'prepare-drag') {
          if (!result.url) throw new Error('Could not drag this file.');
          const file = fileURLToPath(result.url);
          const icon = await app.getFileIcon(file, { size: 'normal' });
          // Revalidate the file and project after the asynchronous icon lookup.
          const checked = await projectFiles(folder, request, ensureAccess);
          if (checked.url !== result.url)
            throw new Error('This file changed. Refresh the folder.');
          ensureAccess();
          preparedFileDrags.set(event.sender.id, {
            sourceId: id, path: request.path, folder, root: fs.realpathSync(folder), file, icon, at: Date.now(), dragging: request.action === 'drag' || (preparedFileDrags.get(event.sender.id)?.file === file && preparedFileDrags.get(event.sender.id)?.dragging === true)
          });
          if (request.action === 'drag') event.sender.startDrag({ file, icon });
          return { path: result.path };
        }
        if (request.action === 'terminal-tab') {
          ensureAccess();
          return {
            ...result,
            terminal: owner.terminals.request(group, {
              action: 'create',
              cwd: result.path,
            }),
          };
        }
        return result;
      }
    );
    ipcMain.handle(
      'site-developer-scripts',
      (event, id: unknown, request: unknown) => {
        const owner = trusted(event);
        if (
          typeof id !== 'string' ||
          !id ||
          id.length > 1024 ||
          !validScriptRequest(request)
        )
          throw new Error('Invalid script request.');
        const group = owner.groupForSource(id);
        const folder = owner.validateGroup(group);
        if (request.action === 'discover' || request.action === 'import') {
          return (async () => {
            const ensureAccess = () => {
              if (
                owner.host.isDestroyed() ||
                owner.groupForSource(id) !== group ||
                owner.validateGroup(group) !== folder
              )
                throw new Error('This project changed. Reopen Scripts.');
            };
            const found = await discoverProjectScripts(folder, ensureAccess);
            ensureAccess();
            const saved = projectScripts(group, folder, { action: 'list' });
            if (request.action === 'discover')
              return {
                scripts: saved,
                ...found,
                candidates: found.candidates.map((candidate) => ({
                  ...candidate,
                  saved: saved.some(
                    (script) =>
                      script.scope === 'project' &&
                      script.command === candidate.command
                  ),
                })),
              };
            const selected = new Set(request.ids);
            const candidates = found.candidates.filter((candidate) =>
              selected.has(candidate.id)
            );
            if (candidates.length !== selected.size)
              throw new Error('Project tasks changed. Scan the project again.');
            return importProjectScripts(group, folder, candidates);
          })();
        }
        if (request.action === 'run') {
          const script = savedProjectScript(group, folder, request.id);
          const terminal = owner.terminals.runCommand(
            group,
            script.name,
            script.command,
            request.cwd
          );
          return {
            scripts: projectScripts(group, folder, { action: 'list' }),
            terminal,
          };
        }
        return { scripts: projectScripts(group, folder, request) };
      }
    );
    ipcMain.handle('site-developer-editors', (event, choose: unknown) => {
      const owner = trusted(event);
      if (choose !== undefined && choose !== true)
        throw new Error('Invalid editor request.');
      return choose ? chooseProjectEditor(owner.host) : installedEditors();
    });
    ipcMain.handle(
      'site-developer-terminal',
      (event, group: unknown, request: unknown) => {
        const owner = trusted(event);
        if (
          typeof group !== 'string' ||
          group.length > 1024 ||
          !validTerminalRequest(request)
        )
          throw new Error('Invalid terminal request.');
        owner.validateGroup(group);
        return owner.terminals.request(group, request);
      }
    );
    ipcMain.handle(
      'site-developer-project',
      (
        event,
        id: unknown,
        action: unknown,
        editorId: unknown,
        folderPath: unknown
      ) => {
        const handler = projects.get(event.sender.id);
        if (!handler || event.senderFrame !== event.sender.mainFrame)
          throw new Error('Untrusted project request.');
        if (
          typeof id !== 'string' ||
          !id ||
          id.length > 1024 ||
          typeof action !== 'string' ||
          ![
            'workspace',
            'choose-folder',
            'folder-permissions',
            'get',
            'link',
            'unlink',
            'terminal',
            'editor',
            'repository',
            'open-link',
            'review-workspace',
            'folder',
          ].includes(action)
        )
          throw new Error('Choose a project action.');
        if (
          editorId !== undefined &&
          (typeof editorId !== 'string' || editorId.length > 4096)
        )
          throw new Error('Invalid editor.');
        if (
          folderPath !== undefined &&
          (!['folder', 'link'].includes(action as string) ||
            typeof folderPath !== 'string' ||
            folderPath.length > 4096)
        )
          throw new Error('Invalid folder breadcrumb.');
        return handler(
          id,
          action as ProjectAction,
          editorId as string | undefined,
          folderPath as string | undefined
        );
      }
    );
  }
  if (!libraries.size)
    ipcMain.handle('site-developer-pages', (event, id: unknown) => {
      const library = libraries.get(event.sender.id);
      if (!library || event.senderFrame !== event.sender.mainFrame)
        throw new Error('Untrusted developer library request.');
      if (typeof id !== 'string' || !id || id.length > 1024)
        throw new Error('Choose a group.');
      return library(id);
    });
  const hostId = host.webContents.id;
  const validateGroup = (group: string) => {
    const source = tabs().find(
      (tab) => !tab.archived && aiGroupId(tab) === group
    );
    if (!source) throw new Error('This group is no longer available.');
    if (isGroupLocked(source))
      throw new Error('Unlock this group to use its terminal.');
    const folder = linkedProjectFolder(group);
    if (!folder) throw new Error('Link a project folder first.');
    return folder;
  };
  const terminals = sharedProjectTerminals(host, (group) => {
    const folder = linkedProjectFolder(group);
    if (!folder) throw new Error('Link a project folder first.');
    return folder;
  });
  const groupForSource = (id: string) => {
    const source = tabs().find((tab) => tab.id === id && !tab.archived);
    if (!source) throw new Error('This group is no longer available.');
    return aiGroupId(source);
  };
  projectHosts.set(hostId, { host, terminals, validateGroup, groupForSource, tabs });
  const audit = () => {
    gitOperations.forEach((running, key) => {
      if (!key.startsWith(`${hostId}:`)) return;
      try { running.validate(); } catch { running.controller.abort(); }
    });
    tabs().forEach((tab) => {
      if (isGroupLocked(tab)) terminals.stopGroup(aiGroupId(tab));
    });
    terminals.prune(new Set(tabs().map(aiGroupId)));
  };
  const offLocks = getGroupLocks().subscribe(() => {
    audit();
    gitSubscriptions.forEach((subscription, key) => {
      if (!key.startsWith(`${hostId}:`)) return;
      try { subscription.validate?.(); } catch { subscription.cancelled = true; subscription.close?.(); gitSubscriptions.delete(key); }
    });
    gitOperations.forEach((running, key) => {
      if (!key.startsWith(`${hostId}:`)) return;
      try { running.validate(); } catch { running.controller.abort(); }
    });
    gitGenerations.forEach((running, key) => {
      if (!key.startsWith(`${hostId}:`)) return;
      try { running.validate(); } catch { running.controller.abort(); }
    });
  });
  const offProjectDrop = registerProjectFolderDrop(host, tabs, () => terminals.prune(), workspace ? async (id, folder) => {
    chosenFolder = folder;
    approvedAILink = false;
    return projects.get(hostId)!(id, 'link', undefined, folder);
  } : undefined);
  const terminalAudit = setInterval(audit, 2000);
  terminalAudit.unref();
  let chosenFolder: string | undefined;
  let approvedAILink = false;
  let linking = false;
  projectLinkers.set(hostId, (folder) => {
    // setup_project links a folder the user approved in the native review,
    // the same way the Developer panel links one chosen in the folder dialog.
    chosenFolder = folder;
    approvedAILink = true;
  });
  projects.set(hostId, async (id, action, editorId, folderPath) => {
    if (action === 'choose-folder') {
      const selection = await projectAction(host, '', action, () => {
        if (host.isDestroyed()) throw new Error('Window closed.');
      });
      chosenFolder = selection?.path;
      approvedAILink = false;
      return selection;
    }
    const approvedLink = approvedAILink;
    if (action === 'link' && folderPath !== undefined) {
      if (linking) throw new Error('Finish linking the current project first.');
      if (folderPath !== chosenFolder)
        throw new Error('Choose the project folder again.');
      chosenFolder = undefined;
      approvedAILink = false;
    }
    const synchronizedSource = async (
      attempt = 0
    ): Promise<IApp | undefined> => {
      const source = tabs().find((tab) => tab.id === id && !tab.archived);
      if (source || attempt >= 10 || host.isDestroyed()) return source;
      // Imports can open settings before their renderer layout sync arrives.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 25);
      });
      return synchronizedSource(attempt + 1);
    };
    const source = await synchronizedSource();
    if (!source) throw new Error('This group is no longer available.');
    const key = aiGroupId(source);
    const check = () => {
      const current = tabs().find((tab) => tab.id === id && !tab.archived);
      if (host.isDestroyed() || !current || aiGroupId(current) !== key)
        throw new Error('This group is no longer available.');
      if (isGroupLocked(current)) throw new Error('Unlock this group to use its project.');
    };
    if (action === 'workspace') {
      check();
      if (isPrivateSession(host.webContents.session))
        throw new Error('Use the temporary workspace in private browsing.');
      if (linking) throw new Error('Finish linking the current project first.');
      const group = aiGroups(tabs()).find(item => item.id === key);
      if (!group) throw new Error('This group is no longer available.');

      folderPath = workspaceFolder(key, 'Files');
      action = 'link';
    }
    if (action === 'link' && linking) throw new Error('Finish linking the current project first.');
    const resume = action === 'link' || action === 'review-workspace' ? workspace?.sync.suspend(key) : undefined;
    if (action === 'link') linking = true;
    let definitions: ReturnType<typeof readWorkspaceManifest>;
    try {
      check();
      if (action === 'get' || action === 'review-workspace') workspace?.sync.inspectFile(key);
      if (action === 'review-workspace') {
        if (!workspace) throw new Error('Project configuration is unavailable.');
        const folder = validateGroup(key);
        const reviewCheck = () => { check(); if (validateGroup(key) !== folder) throw new Error('The linked project changed during review.'); };
        const previous = workspace.sync.previousManifest(key);
        const manifest = readWorkspaceManifest(folder);
        if (!manifest) throw new Error('kudium.workspace.json is unavailable.');
        const saved = projectScripts(key, folder, { action: 'list' });
        const removedScripts = (previous?.scripts || []).filter(old => !(manifest.scripts || []).some(next => next.id === old.id || next.name === old.name && next.command === old.command))
          .flatMap(old => saved.filter(script => script.scope === 'project' && script.name === old.name && script.command === old.command));
        const state = terminals.request(key, { action: 'list' });
        const removedTerminals = (previous?.terminals || []).filter(old => !(manifest.terminals || []).some(next => next.name === old.name))
          .flatMap(old => state.tabs.filter(tab => !tab.running && tab.name === old.name && (tab.cwd || '.') === (old.cwd || '.')));
        await restoreProjectWorkspace(host, id, folder, tabs, workspace.update, reviewCheck, {
          mode: () => workspaceAccess(host).mode(), change: mode => workspaceAccess(host).change(mode), assertChange: () => workspaceAccess(host).assertChange(),
        }, { updating: true, removalDetail: [...removedScripts.map(script => `Remove script: ${script.name}`), ...removedTerminals.map(tab => `Remove stopped terminal: ${tab.name}`)].join('\n') });
        reviewCheck();
        if (serializeWorkspaceManifest(readWorkspaceManifest(folder) || { version: 1 }) !== serializeWorkspaceManifest(manifest)) throw new Error('The configuration changed during review. Review it again.');
        for (const script of removedScripts) {
          const current = projectScripts(key, folder, { action: 'list' }).find(item => item.id === script.id);
          if (current && current.name === script.name && current.command === script.command) projectScripts(key, folder, { action: 'delete', id: script.id });
        }
        for (const tab of removedTerminals) {
          const current = terminals.request(key, { action: 'list' }).tabs.find(item => item.id === tab.id);
          if (current && !current.running && current.name === tab.name && current.cwd === tab.cwd) terminals.request(key, { action: 'remove', tab: tab.id });
        }
        terminals.restoreDefinitions(key, manifest.terminals || []);
        workspace.sync.accept(key, folder, manifest);
        return projectAction(host, key, 'get', check);
      }
      const result = await projectAction(
        host, key, action, check, editorId, folderPath,
        aiGroups(tabs()).find((group) => group.id === key),
        action === 'link' && workspace && !approvedLink ? async (folder) => {
          definitions = readWorkspaceManifest(folder);
          return restoreProjectWorkspace(host, id, folder, tabs, workspace.update, check, {
            mode: () => workspaceAccess(host).mode(),
            change: (mode) => workspaceAccess(host).change(mode),
            assertChange: () => workspaceAccess(host).assertChange(),
          });
        } : undefined
      );
      if (action === 'link' || action === 'unlink') terminals.prune();
      if (action === 'link' && definitions?.terminals) terminals.restoreDefinitions(key, definitions.terminals);
      const notice = workspace?.sync.notice(key);
      if (result) result.workspacePending = workspace?.sync.pending(key);
      if (result && notice) result.instructionsNotice = [...new Set([result.instructionsNotice, notice].filter(Boolean))].join('\n');
      return result;
    } finally {
      if (action === 'link') linking = false;
      resume?.();
    }
  });
  libraries.set(hostId, (id) => {
    const items = tabs();
    const source = items.find((tab) => tab.id === id && !tab.archived);
    if (!source) throw new Error('This group is no longer available.');
    return developerPageSummaries(items, source, contents);
  });
  const offWorkspaceNotice = workspace?.sync.onNotice(() => {
    if (!host.isDestroyed()) host.webContents.send('site-developer-library-changed');
  });
  const offScripts = onProjectScriptsChanged(() => {
    if (!host.isDestroyed())
      host.webContents.send('site-developer-library-changed');
  });
  const offProjects = onProjectChanged((key) => {
    if (
      !host.isDestroyed() &&
      tabs().some((tab) => !tab.archived && aiGroupId(tab) === key)
    )
      host.webContents.send('site-developer-library-changed');
  });
  const offRuntime = onDeveloperStateChanged?.((page) => {
    if (!host.isDestroyed() && tabs().some((tab) => contents(tab.id) === page))
      host.webContents.send('site-developer-library-changed');
  });
  const offChanges = onSiteSettingsChanged((profile) => {
    if (
      !host.isDestroyed() &&
      tabs().some((tab) => !tab.archived && loginProfileKey(tab) === profile)
    )
      host.webContents.send('site-developer-library-changed');
  });
  return () => {
    offWorkspaceNotice?.();
    offProjectDrop();
    offDrop();
    offProjects();
    offScripts();
    offChanges();
    offRuntime?.();
    libraries.delete(hostId);
    transfers.delete(hostId);
    if (!transfers.size) ipcMain.removeHandler('group-transfer');
    projects.delete(hostId);
    projectLinkers.delete(hostId);
    projectHosts.delete(hostId);
    gitOperations.forEach((running, key) => { if (key.startsWith(`${hostId}:`)) { running.controller.abort(); gitOperations.delete(key); } });
    gitGenerations.forEach((running, key) => { if (key.startsWith(`${hostId}:`)) { running.controller.abort(); gitGenerations.delete(key); } });
    gitSubscriptions.forEach((subscription, key) => { if (key.startsWith(`${hostId}:`)) { subscription.cancelled = true; subscription.close?.(); gitSubscriptions.delete(key); } });
    preparedFileDrags.delete(hostId);
    offLocks();
    clearInterval(terminalAudit);
    audit();
    terminals.detachHost(host);
    if (!projects.size)
      [
        'site-developer-project',
        'site-developer-editors',
        'site-developer-terminal',
        'site-developer-scripts',
        'site-developer-files',
        'site-developer-git',
        'site-developer-file-drop',
      ].forEach((channel) => ipcMain.removeHandler(channel));
    if (!libraries.size) ipcMain.removeHandler('site-developer-pages');
  };
}

/** Reuse the Developer panel's group/folder authority for in-app AI tools. */
export function aiDeveloperProjectAccess(
  host: BrowserWindow,
  sourceId: string
) {
  const owner = projectHosts.get(host.webContents.id);
  const project = projects.get(host.webContents.id);
  if (!owner || !project) throw new Error('Developer project is unavailable.');
  const group = owner.groupForSource(sourceId);
  const folder = owner.validateGroup(group);
  const check = () => {
    if (
      host.isDestroyed() ||
      owner.groupForSource(sourceId) !== group ||
      owner.validateGroup(group) !== folder
    )
      throw new Error('Project or group access changed.');
  };
  return {
    group,
    folder,
    check,
    terminals: owner.terminals,
    project: () => project(sourceId, 'get'),
  };
}

/** Link an approved folder to the source's group through the panel's own path. */
export async function aiLinkDeveloperProject(
  host: BrowserWindow,
  sourceId: string,
  folder: string
) {
  const project = projects.get(host.webContents.id);
  const linker = projectLinkers.get(host.webContents.id);
  if (!project || !linker) throw new Error('Developer project is unavailable.');
  linker(folder);
  return project(sourceId, 'link', undefined, folder);
}

export function aiDeveloperProjectInfo(host: BrowserWindow, sourceId: string) {
  const project = projects.get(host.webContents.id);
  if (!project) throw new Error('Developer project is unavailable.');
  return project(sourceId, 'get');
}
