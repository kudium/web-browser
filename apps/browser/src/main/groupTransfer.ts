import { BrowserWindow, dialog } from 'electron';
import fs from 'fs';
import path from 'path';
import {aiGroupId} from '../browser/aiGroups';
import {type WorkspaceManifest,WORKSPACE_MANIFEST_FILE,WORKSPACE_MANIFEST_MAX_BYTES} from '../browser/workspaceManifest';
import {linkedProjectFolder,linkProjectFolder} from './developerProject';
import {readWorkspaceManifest,serializeWorkspaceManifest,writeWorkspaceManifest} from './workspaceManifest';
import {workspaceFromBrowser} from './workspaceBrowserState';
import { randomUUID } from 'crypto';
import { showBrowserDialog } from './dialogs';
import { IApp } from '../types';
import {
  parseGroupWorkspace,
  GroupTransferResult,
} from '../browser/groupTransfer';
import { groupTabs, loginProfileKey } from '../utils/groups';
import {
  getSiteSettings,
  siteOrigin,
  updateSiteSettings,
} from './siteSettings';
import { isGroupLocked } from './groupLocks';

export async function transferGroup(
  host: BrowserWindow,
  tabs: () => IApp[],
  action: unknown,
  id: unknown,
  filePath?: string
): Promise<GroupTransferResult | null> {
  if (action === 'export') {
    const source = tabs().find((tab) => tab.id === id && !tab.archived);
    if (!source || isGroupLocked(source))
      throw new Error('Unlock and select a group to export.');
    const pages = groupTabs(tabs(), source);
    const origins = [
      ...new Set(
        pages
          .map((page) => siteOrigin(page.url))
          .filter((origin): origin is string => !!origin)
      ),
    ];
    const folder = linkedProjectFolder(aiGroupId(source));
    const data = workspaceFromBrowser(tabs(), aiGroupId(source), folder, folder ? readWorkspaceManifest(folder) : undefined);
    data.developer = origins.flatMap(origin => {
      const config = getSiteSettings(loginProfileKey(source), origin).developer;
      return config ? [{origin,config}] : [];
    });
    data.ai = {...data.ai, trusted:false};
    if (!folder) delete data.project;
    const result = await dialog.showSaveDialog(host, {
      defaultPath: folder ? path.join(folder,WORKSPACE_MANIFEST_FILE) : WORKSPACE_MANIFEST_FILE,
      filters: [{name:'Kudium Workspace',extensions:['json']}],
    });
    if (!result.canceled && result.filePath) {
      if (host.isDestroyed() || isGroupLocked(source))
        throw new Error('Group access changed.');
      if (folder && path.resolve(path.dirname(result.filePath)) !== path.resolve(folder) && data.project)
        data.project = {...data.project,path:undefined};
      const contents = serializeWorkspaceManifest(data);
      if (Buffer.byteLength(contents)>WORKSPACE_MANIFEST_MAX_BYTES) throw new Error('Workspace export exceeds the 256 KB limit.');
      if (path.basename(result.filePath) === WORKSPACE_MANIFEST_FILE) writeWorkspaceManifest(path.dirname(result.filePath),data);
      else await fs.promises.writeFile(result.filePath,contents,{mode:0o600});
    }
    return null;
  }
  if (action !== 'import' || typeof id !== 'string' || id.length > 200)
    throw new Error('Choose a group transfer action.');
  let selectedPath = filePath;
  if (!selectedPath) {
    const selected = await dialog.showOpenDialog(host, {
      properties: ['openFile'],
      filters: [{ name: 'Kudium Workspace or legacy group', extensions: ['json'] }],
    });
    if (selected.canceled || !selected.filePaths[0]) return null;
    [selectedPath] = selected.filePaths;
  }
  const file = await fs.promises.open(selectedPath, 'r');
  let data: WorkspaceManifest;
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > 8 * 1024 * 1024)
      throw new Error('Choose a group file smaller than 8 MB.');
    const parsed = JSON.parse(await file.readFile('utf8'));
    if (parsed?.format !== 'kudiumbrowser-group' && stat.size > WORKSPACE_MANIFEST_MAX_BYTES) throw new Error('Choose a workspace file smaller than 256 KB.');
    data = parseGroupWorkspace(parsed);
  } finally {
    await file.close();
  }
  const developer = data.developer || [];
  const pages = data.tabs || [];
  const name = data.group?.name || path.basename(path.dirname(selectedPath));
  let projectFolder: string | undefined;
  if (data.project?.path !== undefined) {
    const base = await fs.promises.realpath(path.dirname(selectedPath));
    try {
      projectFolder = await fs.promises.realpath(path.resolve(base,data.project.path));
      const relative = path.relative(base,projectFolder);
      if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('Project path must stay inside the workspace folder.');
      if (!(await fs.promises.stat(projectFolder)).isDirectory()) throw new Error('Workspace project must be a directory.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') projectFolder = undefined; else throw error;
    }
  }
  const chooseFolder = !!data.project && !projectFolder;
  const hooks = developer.filter(
    ({ config }) =>
      config.before || config.after || config.css || config.hooks?.length
  );
  const affected = pages.filter((page) =>
    hooks.some((entry) => siteOrigin(page.url) === entry.origin)
  );
  const confirmation = await showBrowserDialog(host, {
    type: 'question',
    message: `Import “${name.slice(0, 60)}”?`,
    detail: `${pages.length} tabs will be added as a new group. Logins and private data are not included.${projectFolder ? `\nProject folder: ${projectFolder}` : chooseFolder ? '\nChoose a project folder, or import just the group.' : ''}${data.scripts?.length ? `\n${data.scripts.length} saved commands are included without running them.` : ''}`,
    importReview: {
      pages: pages.map((page) => ({
        name: page.title || new URL(page.url).hostname,
        url: `${new URL(page.url).hostname}${new URL(page.url).pathname}`,
        hooks: affected.includes(page),
      })),
      hooks: hooks.map(({ origin, config }) => ({
        origin,
        source: [
          config.before ? `Before page load\n${config.before}` : '',
          config.after ? `After page load\n${config.after}` : '',
          config.css ? `Styles\n${config.css}` : '',
          ...(config.hooks || []).map((hook) =>
            [
              `${hook.name} · ${hook.path}`,
              hook.before ? `Before page load\n${hook.before}` : '',
              hook.after ? `After page load\n${hook.after}` : '',
              hook.css ? `Styles\n${hook.css}` : '',
            ]
              .filter(Boolean)
              .join('\n\n')
          ),
        ]
          .filter(Boolean)
          .join('\n\n'),
      })),
    },
    buttons: chooseFolder ? ['Import & Choose Folder','Import Without Project','Cancel'] : [hooks.length ? 'Import & Review' : 'Import Group', 'Cancel'],
    defaultId: 0,
    cancelId: chooseFolder ? 2 : 1,
    noLink: true,
  });
  if (host.isDestroyed() || (chooseFolder ? confirmation.response === 2 : confirmation.response !== 0)) return null;
  if (chooseFolder && confirmation.response === 0) {
    const chosen = await dialog.showOpenDialog(host,{title:'Link imported workspace to a project',properties:['openDirectory']});
    if (chosen.canceled || !chosen.filePaths[0] || host.isDestroyed()) return null;
    projectFolder = await fs.promises.realpath(chosen.filePaths[0]);
  }
  const sessionId = randomUUID();
  // A fresh profile carries no cookies, permission grants or project authority.
  developer.forEach(({ origin, config }) =>
    updateSiteSettings(sessionId, origin, {
      developer: {
        ...config,
        enabled: false,
        hooks: config.hooks?.map((hook) => ({ ...hook, enabled: false })),
      },
    })
  );
  const importedTabs: IApp[] = (pages.length ? pages : [{url:'about:blank',title:name}]).map((page) => ({
      id: randomUUID(),
      sessionId,
      spaceId: id,
      name: page.title || new URL(page.url).hostname,
      customName: page.title,
      url: page.url,
      icon: '',
      sessionName: name,
      groupDisplay: data.group?.display || 'folder',
      sessionMode: 'separate',
      sessionNameCustom: true,
      sessionSlug: data.group?.slug,
      sessionIconEmoji: data.group?.emoji,
      sessionHomeURL: data.group?.homeURL,
      tabPinned: page.pinned === true,
      tabDefaultURL: page.defaultURL ?? page.url,
      pinned: true,
    }));
  if (projectFolder) {
    const safe = {...data,project:{...data.project,path:'.'},ai:{...data.ai,mode:undefined,trusted:false},developer:developer.map(({origin,config}) => ({origin,config:{...config,enabled:false,hooks:config.hooks?.map(hook => ({...hook,enabled:false}))}}))};
    const existing = readWorkspaceManifest(projectFolder);
    if (existing?.group && data.group && (existing.group.name !== data.group.name || existing.group.slug !== data.group.slug)) throw new Error('This folder belongs to another workspace. Choose a different project folder.');
    writeWorkspaceManifest(projectFolder,safe);
    linkProjectFolder(aiGroupId(importedTabs[0]),projectFolder,{name,slug:data.group?.slug || name.toLowerCase().replace(/[^a-z0-9]+/g,'-')});
  }
  return {reviewHooks:!!hooks.length,tabs:importedTabs};
}
