import type {DeviceRequest, DeviceReply} from './devices';
import type { AppUpdateAction, AppUpdateState } from './appUpdates';
import type { SidebarPanelDrag, SidebarPanelRequest, SidebarPanelState } from './sidebarPanels';
import type { SiteDeveloperConfig, SiteDeveloperState } from './siteDeveloper';
import type { PageCaptureRequest, PageCaptureResult } from './pageCapture';
import type { HistoryAction, HistoryRecord } from './history';
import type {
  DownloadAction,
  DownloadRecord,
  DownloadRecoveryInfo,
} from './downloads';
import type {
  AccountSyncAction,
  AccountSyncInput,
  AccountSyncStatus,
  RestoredWorkspace,
} from './accountSync';
import type { CloudSyncStatus } from './cloudSync';
import type { ShortcutAction } from './shortcuts';
import type {
  NativeMenuItem,
  NativePrompt,
  NativeTooltipRequest,
} from './nativeUi';
import type {
  BrowserPreferences,
  PreferenceAction,
  PreferenceInfo,
} from './preferences';
import type { IApp } from '../types';
import type { TabThumbnailUpdate } from './tabThumbnails';
import type { TaskManagerRequest, TaskManagerState } from './taskManager';

export interface BrowserTabRequest {
  action:
    | 'create'
    | 'select'
    | 'ai-tab-updated'
    | 'tabs-seen'
    | 'reveal-tab'
    /** Load a sleeping tab without showing it. */
    | 'wake'
    | 'select-group'
    | 'close'
    | 'nested-tab-closed'
    | 'remove'
    | 'unload-group'
    | 'collapse-groups'
    | 'store'
    | 'task-ended'
    | 'open-external'
    | 'open-reference'
    | 'open-sidebar'
    | 'extension-group-update';
  groupAdditions?: IApp[];
  groupOrder?: string[];
  groupChanges?: { id: string; changes: Partial<IApp> }[];
  mutationId?: string;
  url?: string;
  background?: boolean;
  /** Placement only, separate from Chromium's opener relationship. */
  sourceId?: string;
  profileId?: string;
  groupId?: string;
  id?: string;
  ids?: string[];
  app?: IApp;
}

export interface PictureInPictureState {
  available: boolean;
  active: boolean;
  busy?: boolean;
  error?: string;
}
export interface BrowserState {
  id: string;
  url: string;
  title: string;
  devToolsFraction?: number;
  translation?: { source: string; sourceName: string; targetName: string; target?: string; targets?: {code:string; name:string}[]; needed: boolean; translated: boolean; translating: boolean; always: boolean; phase?: 'downloading'; error?: string };
  devToolsDock?: 'right' | 'bottom' | 'window' | 'panel';
  themeColor?: string;
  icon?: string;
  muted?: boolean;
  audible?: boolean;
  mediaPlaying?: boolean;
  sidebarMediaEligible?: boolean;
  pictureInPicture?: PictureInPictureState;
  siteSettings?: {
    protection?: {enabled: boolean; globallyEnabled: boolean; blocked: number; status: import('./protection').BrowserProtectionStatus};
    origin: string;
    certificateError?: string;
    permissions: Record<string, 'ask' | 'allow' | 'block'>;
    backgroundNotifications?: boolean;
    blocked: boolean;
    developer?: SiteDeveloperState;
  };
  /** The browser-action-list tab property accepts only numeric WebContents IDs. */
  extensionContext?: { profile: string; tab: number };
  discarded?: boolean;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  error?: string;
  errorCode?: number;
  failedURL?: string;
  initialLoading?: boolean;
}
export interface NativeOverlayReady { surface: 'page' | 'panel'; token: number; }

export interface BrowserLayout {
  ambient?: boolean;
  /** Existing visible slots only; apps must be empty and focusedId omitted. */
  geometryOnly?: boolean;
  focusedId?: string;
  suspended?: boolean;
  sidebarSuspended?: boolean;
  /** Bound native snapshot preparation for the temporary left sidebar. */
  sidebarOverlay?: boolean;
  sidebarHidden?: boolean;
  sidebarOverlayToken?: number;
  /** Correlate popup readiness with this window's current suspension request. */
  nativeOverlayToken?: number;
  panelOverlayToken?: number;
  apps: IApp[];
  /** Addresses copied from live pages are snapshots, never navigation requests. */
  observedURLTabIds?: string[];
  visible: {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }[];
}
export interface BrowserCommand {
  translationTarget?: string;
  devToolsFraction?: number;
  devToolsLive?: boolean;
  id: string;
  action:
    | 'extension-group-result'
    | 'focus-chrome'
    | 'back'
    | 'forward'
    | 'reload'
    | 'reload-ignore-cache'
    | 'clear-cookies-reload'
    | 'reload-menu'
    | 'allow-insecure-page'
    | 'stop'
    | 'navigate'
    | 'open-reference'
    | 'settings'
    | 'extensions'
    | 'menu'
    | 'page-translate'
    | 'page-translation-original'
    | 'page-translation-always'
    | 'page-translation-target'
    | 'page-devtools-panel'
  | 'page-devtools-right'
    | 'page-devtools-bottom'
    | 'page-devtools-window'
    | 'page-devtools-menu'
    | 'page-devtools-resize'
    | 'page-devtools-close'
    | 'page-devtools'
    | 'print'
    | 'copy-clean-link'
    | 'zoom-in'
    | 'zoom-out'
    | 'zoom-reset'
    | 'find'
    | 'clear-data'
    | 'media-play-pause'
    | 'media-previous'
    | 'media-next'
    | 'toggle-mute'
    | 'toggle-picture-in-picture'
    | 'toggle-ad-blocking'
    | 'set-permission'
    | 'set-background-notifications'
    | 'reset-permissions'
    | 'close-group'
    | 'unload-other-groups'
    | 'unload-space-groups'
    | 'unload-tab'
    | 'close-nested-tab'
    | 'close-page-tab'
    | 'open-site-developer'
    | 'toggle-site-hook'
    | 'run-site-hook'
    | 'set-site-developer'
    | 'ask-hook-ai'
    | 'clear-site-developer-logs'
    | 'activate-hook-notification'
    | 'revoke-hook-notification';
  url?: string;
  developer?: SiteDeveloperConfig;
  run?: boolean;
  reloadAfterSave?: boolean;
  prompt?: string;
  extensionId?: string;
  grantId?: string;
  hookId?: string;
  mutationId?: string;
  error?: string;
  permission?: string;
  choice?: 'ask' | 'allow' | 'block';
}

export type BrowserShortcut =
  | ShortcutAction
  | 'shortcut-hints-start'
  | 'shortcut-hints-end'
  | 'tab-switcher-next'
  | 'tab-switcher-previous'
  | 'tab-switcher-commit'
  | 'tab-switcher-cancel'
  | 'sidebar-or-save'
  | 'new-session'
  | 'new-space'
  | 'import-group'
  | 'export-group'
  | 'group-settings'
  | 'assistant'
  | 'ai-tasks'
  | 'developer'
  | 'page-devtools-panel'
  | 'page-devtools-right'
  | 'page-devtools-bottom'
  | 'page-devtools-window'
  | 'page-devtools-close'
  | 'site-settings';

export type SpaceWheelEvent =
  | { available: boolean }
  | {
      x: number;
      y: number;
      deltaX: number;
      deltaY: number;
      phase: number;
      momentum: number;
    };

export interface BrowserSnapshot {
  /** A docked inspector keeps the owning page ID for access checks. */
  surface?: 'devtools';
  presentationId?: string;
  previewOnly?: boolean;
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  image: string;
}

export type { BrowserPreferences } from './preferences';

export interface TabSessionTransferReply {
  result: 'copied' | 'existing' | 'shared' | 'empty';
  sessionId?: string;
  /** The website checked in main; Replace is limited to it. */
  origin?: string;
}
export interface BrowserClient {
  visualRequest(request: unknown): Promise<void>;
  hookVisuals(): Promise<import('./hookVisuals').HookVisualState>;
  onHookVisuals(callback: (state: import('./hookVisuals').HookVisualState) => void): () => void;
  onTabThumbnails(callback: (update: TabThumbnailUpdate) => void): () => void;
  /** `replace` names the approved site origin whose destination session is overwritten; ask first. */
  transferTabSession(sourceId: string, targetId?: string, copySession?: boolean | { replace: string }): Promise<TabSessionTransferReply>;
  devices(request: DeviceRequest): Promise<DeviceReply>;
  onDevices(callback: () => void): () => void;
  onDeviceReveal(callback: () => void): () => void;
  sidebarPanels(request: SidebarPanelRequest): Promise<SidebarPanelState>;
  onSidebarPanelDrag(callback: (drag: SidebarPanelDrag) => void): () => void;
  onSidebarPanels(callback: (state: SidebarPanelState) => void): () => void;
  taskManager(request: TaskManagerRequest): Promise<TaskManagerState>;
  removeGroup(
    id: string,
    allowArchive?: boolean
  ): Promise<{ removed: boolean; ids?: string[]; archive?: boolean }>;
  capture(request: PageCaptureRequest): Promise<PageCaptureResult>;
  tooltip(request: NativeTooltipRequest): Promise<void>;
  shortcutHints?(hints: import('./nativeUi').NativeShortcutHint[]): Promise<boolean>;
  nativeMenu(items: NativeMenuItem[]): Promise<string | null>;
  copyLinks(links: { url: string; title?: string }[], markdown?: boolean): Promise<void>;
  copyForAI(reference: string): Promise<void>;
  /** Announce an automatic Favorites layout change, with Undo. */
  favoritesLayoutSwitched(shown: 'icons' | 'list'): Promise<void>;
  confirm(prompt: NativePrompt): Promise<boolean>;
  choose(prompt: import('./nativeUi').NativeChoicePrompt): Promise<import('./nativeUi').NativeChoice>;
  showEmojiPicker(): Promise<void>;
  chooseSpaceIcon(): Promise<string | null>;
  onAIFillForm?(callback: (sourceId: string) => void): () => void;
  onAISelection?(callback: (text: string) => void): () => void;
  onTabRequest(callback: (request: BrowserTabRequest) => void): () => void;
  history(action: HistoryAction, id?: string): Promise<HistoryRecord[]>;
  onHistory(callback: (records: HistoryRecord[]) => void): () => void;
  searchSuggestions(query: string, engineId?: string): Promise<string[]>;
  downloads(action: DownloadAction, id?: string): Promise<DownloadRecord[]>;
  downloadThumbnail(id: string): Promise<string | null>;
  managedWorkspace(action: import('./kudiumWorkspace').WorkspaceAction): Promise<import('./kudiumWorkspace').WorkspaceInfo>;
  downloadRecovery(): Promise<DownloadRecoveryInfo>;
  onDownloads(callback: (records: DownloadRecord[]) => void): () => void;
  sync(layout: BrowserLayout): void;
  command(command: BrowserCommand): void;
  accountSync(
    action: AccountSyncAction,
    input?: AccountSyncInput
  ): Promise<AccountSyncStatus | RestoredWorkspace>;
  onAccountSyncWorkspace(callback: () => void): () => void;
  nativeAppearance?: (appearance: 'system' | 'light' | 'dark') => Promise<void>;
  preferences(
    action: 'get' | 'open' | 'update' | 'migrate-favorites-layout',
    patch?: Partial<BrowserPreferences> & {
      personalDataScope?: string;
      personalDataAction?: 'add';
      section?:
        | 'archive'
        | 'sync'
        | 'import'
        | 'passwords'
        | 'spaces'
        | 'hooks' | 'appearance' | 'shortcuts' | 'performance' | 'routing' | 'ai' | 'extensions' | 'storage' | 'devices'
        | 'updates';
    }
  ): Promise<BrowserPreferences>;
  appUpdates(action: AppUpdateAction): Promise<AppUpdateState>;
  onAppUpdates(callback: (state: AppUpdateState) => void): () => void;
  preferenceAction(
    action: PreferenceAction,
    profileId?: string,
    storage?: import('./siteStorage').StorageClearRequest | import('./siteStorage').StorageSiteRequest | { refresh?: boolean } | { proxy: import('./advancedPreferences').ProxyPreference }
  ): Promise<
    | PreferenceInfo
    | import('./protection').BrowserProtectionStatus
    | BrowserPreferences
    | CloudSyncStatus
    | { kind: 'diagnostic'; text: string }
    | import('./advancedPreferences').ConnectionCheck
    | import('./siteStorage').StorageReport
    | import('./siteStorage').StorageClearResult
      | import('./siteStorage').StorageSiteResult
    | null
  >;
  onPreferences(
    callback: (preferences: BrowserPreferences) => void
  ): () => void;
  onNativeOverlayReady(callback: (event: NativeOverlayReady) => void): () => void;
  onSidebarHoverEdge(callback: (inside: boolean) => void): () => void;
  onSidebarOverlayReady(callback: (token: number) => void): () => void;
  onSnapshots(callback: (frames: BrowserSnapshot[]) => void): () => void;
  onSpaceWheel(callback: (event: SpaceWheelEvent) => void): () => void;
  onShortcut(callback: (shortcut: BrowserShortcut) => void): () => void;
  onState(callback: (state: BrowserState) => void): () => void;
}
export interface BrowserBackend<Host> {
  readonly id: string;
  attach(host: Host, storageReady?: Promise<void>): () => void;
}
