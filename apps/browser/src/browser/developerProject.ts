export type ProjectAction =
  | 'workspace'
  | 'choose-folder'
  | 'get'
  | 'link'
  | 'unlink'
  | 'terminal'
  | 'editor'
  | 'repository'
  | 'open-link'
  | 'review-workspace'
  | 'folder-permissions'
  | 'folder';
export interface DeveloperProject {
  managed?: boolean;
  name: string;
  path: string;
  repository?: string;
  links?: { id: string; label: string; url?: string; path?: string }[];
  available: boolean;
  instructionsNotice?: string;
  workspacePending?: boolean;
  workspaceError?: { message: string; line?: number; column?: number };
  folderAccessBlocked?: boolean;
  permissionsSettingsAvailable?: boolean;
  breadcrumbs?: { name: string; path: string }[];
}
export interface ProjectEditor {
  id: string;
  name: string;
  icon?: string;
}
export interface ProjectEditors {
  editors: ProjectEditor[];
  preferred?: string;
}
export type ProjectTerminalRequest =
  | {
      action: 'open' | 'attach' | 'restart';
      tab?: string;
      cols: number;
      rows: number;
    }
  | { action: 'write'; tab?: string; data: string }
  | { action: 'resize'; tab?: string; cols: number; rows: number }
  | { action: 'close' | 'remove' | 'clear'; tab?: string }
  | { action: 'list' | 'show' }
  | { action: 'read'; tab: string }
  | { action: 'create'; cwd?: string }
  | { action: 'duplicate'; tab: string }
  | { action: 'select'; tab: string }
  | { action: 'rename'; tab: string; name: string }
  | { action: 'preferences'; open?: boolean; height?: number };
export interface ProjectCommandReceipt {
  id: string;
  status: 'running' | 'completed' | 'interrupted';
  startedAt: number;
  finishedAt?: number;
  exitCode?: number;
}
export interface ProjectTerminalTab {
  id: string;
  name: string;
  running: boolean;
  restored: boolean;
  cwd?: string;
  command?: ProjectCommandReceipt;
}
export interface ProjectTerminalState {
  command?: ProjectCommandReceipt;
  data: string;
  running: boolean;
  sequence: number;
  tabs: ProjectTerminalTab[];
  selected: string;
  open: boolean;
  height: number;
}
export interface ProjectTerminalEvent {
  definitionsChanged?: boolean;
  group: string;
  tab?: string;
  data?: string;
  exitCode?: number;
  stopped?: boolean;
  error?: string;
  sequence: number;
}
export function projectErrorMessage(reason: unknown) {
  const message = String(reason);
  if (/\b(?:EPERM|EACCES)\b/.test(message))
    return 'Kudium cannot access this project folder. Check its permissions or choose another folder.';
  return message
    .replace(
      /^(?:Error: )?Error invoking remote method '[^']+': (?:Error: )?/,
      '',
    )
    .replace(/^Error: /, '');
}

export interface ProjectScript {
  id: string;
  name: string;
  command: string;
  scope: 'project' | 'global';
}
export type ProjectScriptRequest =
  | { action: 'list' }
  | { action: 'discover' }
  | { action: 'import'; ids: string[] }
  | {
      action: 'save';
      id?: string;
      name: string;
      command: string;
      scope: 'project' | 'global';
    }
  | { action: 'delete'; id: string }
  | { action: 'run'; id: string; cwd?: string };
export interface ProjectScriptCandidate {
  id: string;
  name: string;
  command: string;
  source: string;
  kind: 'task' | 'standard';
  saved?: boolean;
}
export interface ProjectScriptResult {
  candidates?: ProjectScriptCandidate[];
  warnings?: string[];
  imported?: number;
  scripts: ProjectScript[];
  terminal?: ProjectTerminalState;
}

export type ProjectFilesRequest = (
  | {
      action: 'list' | 'preview' | 'open-tab' | 'drag' | 'prepare-drag';
      path: string;
      hidden?: boolean;
    }
  | {
      action: 'editor' | 'reveal' | 'trash' | 'terminal' | 'terminal-tab';
      path: string;
    }
  | {
      action: 'create-file' | 'create-folder' | 'rename' | 'duplicate';
      path: string;
      name: string;
    }
  | { action: 'save'; path: string; text: string; version: string }) & { sensitive?: boolean; includeGenerated?: boolean; offset?: number; length?: number };
export interface ProjectFileEntry {
  name: string;
  path: string;
  kind: 'folder' | 'file' | 'link' | 'other';
}
export interface ProjectFilesResult {
  path: string;
  terminal?: ProjectTerminalState;
  url?: string;
  entries?: ProjectFileEntry[];
  truncated?: boolean;
  file?: {
    name: string;
    path: string;
    size: number;
    modifiedAt?: string;
    type?: string;
    offset?: number;
    nextOffset?: number;
    truncated?: boolean;
    imageURL?: string;
    media?: { type: string; url: string };
    text?: string;
    version?: string;
    notice?: string;
  };
}

export function projectFolderAccessNotice(macOS: boolean) {
  return macOS
    ? 'Folder access is blocked. Allow Kudium Browser in System Settings > Privacy & Security > Files and Folders, then retry. Relinking does not override a macOS privacy denial.'
    : 'Folder access is blocked. Check this folder’s permissions, then retry.';
}
