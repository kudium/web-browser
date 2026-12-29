import type { BrowserClient } from './contracts';
import { EMPTY_SIDEBAR_PANELS } from './sidebarPanels';

// The renderer uses this contract; transport selection belongs to this adapter.
export const browser: BrowserClient = {
  onTabThumbnails: callback => window.electron?.browser?.onTabThumbnails?.(callback) ?? (() => {}),
  transferTabSession: (sourceId, targetId, copySession) => window.electron.browser.transferTabSession(sourceId, targetId, copySession),
  devices: request => window.electron.browser.devices(request),
  onDevices: callback => window.electron.browser.onDevices(callback),
  onDeviceReveal: callback => window.electron?.browser?.onDeviceReveal?.(callback) ?? (() => {}),
  sidebarPanels: (request) => window.electron?.browser?.sidebarPanels?.(request) ?? Promise.resolve(EMPTY_SIDEBAR_PANELS),
  onSidebarPanels: (callback) => window.electron?.browser?.onSidebarPanels?.(callback) ?? (() => {}),
  taskManager: (request) => window.electron.browser.taskManager(request),
  visualRequest: request => window.electron?.hookVisuals?.request(request) ?? Promise.resolve(),
  hookVisuals: () => window.electron?.hookVisuals?.get() ?? Promise.resolve({appearances:[],decorations:[]}),
  onHookVisuals: callback => window.electron?.hookVisuals?.onChange(callback) ?? (() => {}),
  nativeAppearance: (appearance) =>
    window.electron?.browser?.nativeAppearance?.(appearance) ??
    Promise.resolve(),
  removeGroup: (id, allowArchive) =>
    window.electron.browser.removeGroup(id, allowArchive),
  capture: (request) => window.electron.browser.capture(request),
  history: (action, id) => window.electron.browser.history(action, id),
  onHistory: (callback) => window.electron.browser.onHistory(callback),
  searchSuggestions: (query, engineId) => window.electron?.browser?.searchSuggestions?.(query, engineId) ?? Promise.resolve([]),
  downloads: (action, id) => window.electron.browser.downloads(action, id),
  managedWorkspace: action => window.electron.browser.managedWorkspace(action),
  downloadRecovery: () => window.electron.browser.downloadRecovery(),
  downloadThumbnail: (id) => window.electron.browser.downloadThumbnail(id),
  onDownloads: (callback) => window.electron.browser.onDownloads(callback),
  tooltip: (request) => window.electron.browser.tooltip(request),
  shortcutHints: (hints) => window.electron?.browser?.shortcutHints?.(hints) ?? Promise.resolve(false),
  nativeMenu: (items) => window.electron.browser.nativeMenu(items),
  favoritesLayoutSwitched: shown => window.electron?.browser?.favoritesLayoutSwitched?.(shown) ?? Promise.resolve(),
  copyForAI: async reference => {
    await navigator.clipboard.writeText(reference);
    // Copy remains successful if its optional feedback cannot be displayed.
    await (window.electron?.browser?.copyForAIFeedback?.() ?? Promise.resolve()).catch(() => {});
  },
  confirm: (prompt) => window.electron.browser.confirm(prompt),
  choose: (prompt) => window.electron.browser.choose(prompt),
  showEmojiPicker: () => window.electron.browser.showEmojiPicker(),
  chooseSpaceIcon: () => window.electron.browser.chooseSpaceIcon(),
  onAIFillForm: (callback) => window.electron.browser.onAIFillForm(callback),
  onAISelection: (callback) => window.electron.browser.onAISelection(callback),
  onTabRequest: (callback) => window.electron.browser.onTabRequest(callback),
  sync: (layout) => window.electron.browser.sync(layout),
  command: (command) => window.electron.browser.command(command),
  accountSync: (action, input) =>
    window.electron.browser.accountSync(action, input),
  onAccountSyncWorkspace: (callback) => window.electron.browser.onAccountSyncWorkspace(callback),
  preferences: (action, patch) =>
    window.electron.browser.preferences(action, patch),
  appUpdates: (action) => window.electron.browser.appUpdates(action),
  onAppUpdates: (callback) => window.electron.browser.onAppUpdates(callback),
  preferenceAction: (action, profileId, storage) =>
    window.electron.browser.preferenceAction(action, profileId, storage),
  onPreferences: (callback) => window.electron.browser.onPreferences(callback),
  onNativeOverlayReady: (callback) => window.electron.browser.onNativeOverlayReady(callback),
  onSidebarHoverEdge: (callback) => window.electron.browser.onSidebarHoverEdge(callback),
  onSidebarOverlayReady: (callback) => window.electron.browser.onSidebarOverlayReady(callback),
  onSnapshots: (callback) => window.electron.browser.onSnapshots(callback),
  onSpaceWheel: (callback) => window.electron.browser.onSpaceWheel(callback),
  onShortcut: (callback) => window.electron.browser.onShortcut(callback),
  onState: (callback) => window.electron.browser.onState(callback),
};
