import type { BrowserWindow } from 'electron';
import {
  aiDeveloperProjectAccess,
  aiDeveloperProjectInfo,
} from './siteDeveloperLibrary';
import { projectFiles, validFilesRequest } from './projectFiles';
import {
  projectScripts,
  savedProjectScript,
  validScriptRequest,
} from './projectScripts';

import type { AIProjectTool } from '../browser/ai';
import type { AIAccessMode } from '../browser/aiPermissions';
import fs from 'fs/promises';
import { realpathSync, statSync } from 'fs';
import path from 'path';
import { aiProjectCommands, projectPreviewURL } from './aiProjectCommands';

/**
 * Shell execution is a sensitive action: reviewed in Ask first and Standard
 * (once per run there), automatic in Full access. The taint rule in ai.ts can
 * still force a review after foreign page reads.
 */
export function requiresAIProjectApproval(
  mode: AIAccessMode,
  execution: boolean,
  read: boolean,
) {
  if (execution) return mode !== 'full';
  return mode !== 'full' && !(read && mode === 'standard');
}

export async function aiProjectTool(options: {
  host: BrowserWindow;
  sourceId: string;
  managedFolder?: string;
  reviewMetadata?: boolean;
  groupLabel?: string;
  name: AIProjectTool;
  args: Record<string, unknown>;
  signal: AbortSignal;
  check: () => void;
  owner?: string;
  review: (
    message: string,
    detail: string,
    execution: boolean,
    read: boolean,
    technicalDetail?: string,
    forceReview?: boolean,
  ) => Promise<void>;
}) {
  const { host, sourceId, name, args, signal, review } = options;
  options.check();
  if (name === 'get_project') {
    if (options.reviewMetadata) {
      await review('Inspect this group’s linked project?', 'Read project details, scripts and terminal names.',false,true,undefined,true);
      options.check();
    }
    const project = await aiDeveloperProjectInfo(host, sourceId);
    options.check();
    if (!project)
      return {
        linked: false,
        next: 'Ask the user to link a folder in this group’s Developer settings.',
      };
    const workspace = project.available
      ? aiDeveloperProjectAccess(host, sourceId)
      : undefined;
    workspace?.check();
    if (workspace && workspace.folder !== project.path)
      throw new Error('Project folder changed. Read project settings again.');
    return {
      linked: true,
      name: project.name,
      path: project.path,
      repository: project.repository,
      available: project.available,
      ...(workspace
        ? {
            scripts: projectScripts(workspace.group, workspace.folder, {
              action: 'list',
            }).map(({ id, name: scriptName, scope }) => ({
              id,
              name: scriptName,
              scope,
            })),
            terminals: workspace.terminals.request(workspace.group, {
              action: 'list',
            }).tabs,
            approvedCommands: await aiProjectCommands(
              workspace.folder,
              options.check,
            ),
          }
        : {}),
      capabilities: ['project_files', 'project_scripts', 'project_terminal'],
      terminalSandboxed: false,
    };
  }
  const access = options.managedFolder ? undefined : aiDeveloperProjectAccess(host, sourceId);
  const check = () => {
    signal.throwIfAborted();
    options.check();
    access?.check();
  };
  check();
  if (name === 'project_files') {
    const folder = options.managedFolder ?? access!.folder;
    const request = args.fileRequest;
    if (
      !validFilesRequest(request) ||
      ![
        'list',
        'preview',
        'open-tab',
        'save',
        'create-file',
        'create-folder',
        'rename',
        'duplicate',
        'trash',
      ].includes(request.action)
    )
      throw new Error('Choose a supported project file operation.');
    const read = ['list', 'preview'].includes(request.action);
    const root = await fs.realpath(folder);
    if (options.managedFolder && root !== folder) throw new Error('Workspace folder changed.');
    const candidate = path.resolve(root, request.path);
    const relative = path.relative(root, candidate);
    if (
      path.isAbsolute(request.path) ||
      relative === '..' ||
      relative.startsWith(`..${path.sep}`)
    )
      throw new Error('Use a project-relative path inside the linked project.');
    const resolved = await fs.realpath(candidate).catch(() => candidate);
    const checkLinks = () => {
      if (!options.managedFolder) return;
      const stat = statSync(candidate, { throwIfNoEntry: false });
      if (stat?.isFile() && stat.nlink > 1)
        throw new Error('Managed files cannot have multiple hard links.');
    };
    checkLinks();
    const sensitive =
      /(?:^|[\\/])(?:\.env(?:\..*)?|\.ssh|\.aws|\.azure|credentials(?:\..*)?|secrets?(?:\..*)?|id_(?:rsa|ed25519)|[^\\/]+\.(?:pem|key|p12|pfx))$/i.test(
        request.path,
      ) ||
      /(?:^|[\\/])(?:\.env(?:\..*)?|\.ssh|\.aws|credentials(?:\..*)?|secrets?(?:\..*)?|[^\\/]+\.(?:pem|key|p12|pfx))(?:[\\/]|$)/i.test(
        resolved,
      );
    if (sensitive && !request.sensitive)
      throw new Error(
        'Sensitive project files are protected. Explicitly request fileRequest.sensitive:true only when the user authorized this file; local approval is required in every access mode.',
      );
    await review(
      `${read ? 'Read' : 'Update'} project ${
        request.action === 'list' ? 'folder' : 'file'
      }?`,
      `${options.groupLabel ? 'Group: '+options.groupLabel+'\n' : ''}${folder}\n${request.path || '.'}\nAction: ${request.action}${
        'name' in request ? `\nName: ${request.name}` : ''
      }${
        request.action === 'save'
          ? `\nReplace contents (${request.text.length} characters).`
          : ''
      }`,
      false,
      read,
      request.action === 'save' ? request.text : undefined,
      sensitive || request.action === 'trash',
    );
    check();
    const fileCheck = () => {
      checkLinks();
      check();
      if (options.managedFolder && realpathSync(folder) !== root)
        throw new Error('Workspace folder changed.');
      try {
        if (realpathSync(candidate) !== resolved)
          throw new Error('Project file target changed during access. Read it again before continuing.');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        // Creating, renaming and trashing can legitimately remove the original path.
      }
    };
    const result = await projectFiles(folder, request, fileCheck);
    check();
    if (result.entries && !request.includeGenerated)
      result.entries = result.entries.filter(
        (entry) =>
          ![
            'node_modules',
            '.git',
            '.next',
            '.nuxt',
            'dist',
            'build',
            'coverage',
            '.cache',
            'release-artifacts',
          ].includes(entry.name),
      );
    return result;
  }
  if (!access) throw new Error('Choose a linked project.');
  const stopOnAbort = (tab: string) => {
    const stop = () => {
      try {
        access.terminals.request(access.group, { action: 'close', tab });
      } catch {
        /* Group revocation/unlink also stops its terminals. */
      }
    };
    signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) stop();
  };
  check();
  if (name === 'project_scripts') {
    const request = args.scriptRequest;
    if (
      !validScriptRequest(request) ||
      !['list', 'save', 'delete', 'run'].includes(request.action) ||
      (request.action === 'save' && request.scope !== 'project')
    )
      throw new Error('AI can save scripts only in this project.');
    const script =
      request.action === 'run' ||
      request.action === 'delete' ||
      (request.action === 'save' && request.id)
        ? savedProjectScript(access.group, access.folder, request.id!)
        : undefined;
    if (script && request.action !== 'run' && script.scope !== 'project')
      throw new Error('AI cannot modify shared scripts from a project.');
    let scriptDetail = 'List available action scripts';
    if (script) scriptDetail = `${script.name}\n${script.command}`;
    else if (request.action === 'save')
      scriptDetail = `${request.name}\n${request.command}`;
    await review(
      request.action === 'run'
        ? 'Run project action script?'
        : `${
            request.action === 'list' ? 'Read' : 'Update'
          } project action scripts?`,
      `${access.folder}\n${scriptDetail}`,
      request.action === 'run',
      request.action === 'list',
      undefined,
      request.action === 'run',
    );
    check();
    if (
      script &&
      JSON.stringify(
        savedProjectScript(access.group, access.folder, script.id),
      ) !== JSON.stringify(script)
    )
      throw new Error('Script changed during approval. Review it again.');
    if (request.action === 'run' && script) {
      const terminal = access.terminals.runCommand(
        access.group,
        script.name,
        script.command,
      );
      stopOnAbort(terminal.selected);
      return {
        terminal,
        next: 'Use project_terminal read with this terminal ID to inspect output. Starting a command does not mean it succeeded.',
      };
    }
    return { scripts: projectScripts(access.group, access.folder, request) };
  }
  const action = args.terminalAction;
  const owner = options.owner || 'builtin';
  if (
    !['discover', 'list', 'read', 'run', 'stop', 'preview'].includes(
      String(action),
    )
  )
    throw new Error('Choose a terminal operation.');
  if (action === 'discover') return aiProjectCommands(access.folder, check);
  if (action === 'run') {
    const { commands } = await aiProjectCommands(access.folder, check);
    const command = commands.find((entry) =>
      args.commandId
        ? entry.id === args.commandId
        : entry.command === args.command,
    );
    if (!command)
      throw new Error(
        'Command is not in the approved project registry. Call project_terminal discover and pass commandId. Shell operators, arbitrary commands and extra arguments are not supported.',
      );
    const timeoutMs =
      args.timeoutMs === undefined ? 600000 : Number(args.timeoutMs);
    if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 3600000)
      throw new Error(
        'timeoutMs must be between 100 and 3600000. Development servers also have this deadline.',
      );
    await review(
      'Run command in project terminal?',
      `${access.folder}\n\n${command.command}`,
      true,
      false,
      undefined,
      command.requiresApproval,
    );
    check();
    const latest = (
      await aiProjectCommands(access.folder, check)
    ).commands.find((entry) => entry.id === command.id);
    if (!latest)
      throw new Error(
        'Project command changed during approval. Discover and review it again.',
      );
    const result = access.terminals.runControlled(
      access.group,
      latest,
      owner,
      timeoutMs,
    );
    stopOnAbort(result.terminal.selected);
    return {
      ...result,
      next: 'Read with terminalId=execution.executionId for stdout/stderr/exit status. preview with this ID detects a reachable loopback URL and opens it in this group. stop terminates the process tree. A running status is not success.',
    };
  }
  await review(
    action === 'stop' ? 'Stop project terminal?' : 'Read project terminal?',
    `${access.folder}\n${String(args.terminalId || 'Terminal list')}`,
    false,
    action !== 'stop',
  );
  check();
  const state = access.terminals.request(access.group, { action: 'list' });
  const ids = access.terminals.controlledIds(access.group, owner);
  if (action === 'list')
    return {
      tabs: state.tabs.filter((tab) => ids.includes(tab.id)),
      selected: state.selected,
    };
  if (typeof args.terminalId !== 'string' || !ids.includes(args.terminalId))
    throw new Error('Choose a terminal ID from this project.');
  const execution = access.terminals.controlledResult(
    access.group,
    args.terminalId,
    owner,
  );
  if (action === 'stop') {
    const terminal = access.terminals.request(access.group, {
      action: 'close',
      tab: args.terminalId,
    });
    return {
      terminal,
      execution: access.terminals.controlledResult(
        access.group,
        args.terminalId,
        owner,
      ),
      next: 'Read until running:false to confirm process termination.',
    };
  }
  if (action === 'preview') {
    if (!execution?.running)
      throw new Error(
        'Start an approved development script first, then preview its execution ID.',
      );
    const url = await projectPreviewURL(
      `${execution.stdout}\n${execution.stderr}`,
      check,
    );
    if (!url)
      return {
        execution,
        ready: false,
        next: 'No reachable loopback server URL yet. Read startup errors and retry preview after the server announces its actual port.',
      };
    return { execution, ready: true, url };
  }
  const output = access.terminals.request(access.group, {
    action: 'read',
    tab: args.terminalId,
  });
  return {
    ...(execution ? { execution } : {}),
    ...output,
    data: output.data.slice(-24000),
    truncated: output.data.length > 24000,
  };
}
