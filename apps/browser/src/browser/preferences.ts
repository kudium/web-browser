import { layoutOptions } from './spaceLayout';
import type { AutofillPopupPlacement } from './autofillPopupPlacement';
import { emptyWorkspaceAppearance, type WorkspaceAppearance } from './workspaceAppearance';
import type { ActivitySoundName } from './activitySound';
import type { LinkRoutingRule } from './linkRouting';
import { AdvancedPreferences, defaultAdvanced } from './advancedPreferences';
import { defaultSyncSettings, SyncSettings } from './cloudSync';
import { defaultShortcuts, ShortcutBindings } from './shortcuts';
import { SearchEngine, defaultSearchEngines } from './searchEngines';

/** Shared, engine-neutral preferences. Add controls to the registry below. */
export interface BrowserPreferences {
  workspaceAppearance: WorkspaceAppearance;
  pageTranslation: { target: string; always: Record<string, string>; never: string[] };
  setupCompleted: boolean;
  startPage: 'kudium' | 'blank' | 'custom';
  startPageURL: string;
  spaceFontSize: number;
  spaceBackground: boolean;
  favoritesLayout: 'auto' | 'icons' | 'list' | 'groups';
  /** 1 once Automatic exists, so a saved Icons is a choice rather than the old default. */
  favoritesLayoutVersion: number;
  showSpaceSuggestions: boolean;
  linkRoutingRules: LinkRoutingRule[];
  systemSpaceRetentionDays: number;
  advanced: AdvancedPreferences;
  automaticallyDownloadUpdates: boolean;
  automaticallyInstallUpdates: boolean;
  shareUsageDiagnostics: boolean;
  usageDiagnosticsConsentVersion: number;
  writeBrowserInstructions: boolean;
  /** Days of AI activity and AI run audit log to keep; 0 keeps everything. */
  auditRetentionDays: number;
  /** Days of Activity panel entries to keep; 0 keeps everything. */
  activityRetentionDays: number;
  /** Days a note without to-dos may go unopened before it is deleted; 0 never. */
  noteRetentionDays: number;
  tabDisplayMode: 'horizontal' | 'horizontal-only' | 'hover' | 'click';
  tabOverflowMode: 'dropdown' | 'scroll';
  horizontalTabPreviews: boolean;
  hoverTabPreviews: boolean;
  folderHoverPreviews: boolean;
  nestedLinkTabs: boolean;
  automaticPictureInPicture: boolean;
  showUnpinnedGroups: boolean;
  autoCollapseGroups: 'after-inactivity' | 'end-of-day' | 'never';
  autoCollapseGroupsAfterMinutes: number;
  /** When unused quick tabs close; they always close when the browser quits. */
  quickTabsClose: import('../utils/quickTabs').QuickTabClose;
  quickTabsCloseAfterMinutes: number;
  addressBarPlacement: 'page' | 'sidebar' | 'header';
  personalDataAutofill: boolean;
  personalDataAutofillOnFocus: boolean;
  personalDataAutofillExcludedSites: string[];
  personalDataAutofillPopupPositions: Record<string, AutofillPopupPlacement>;
  personalDataAutofillPositions: Record<string, { side: 'left' | 'right'; x: number; y: number }>;
  addressBarFullUrl: boolean;
  showLinkPreview: boolean;
  addressBarExtensionsExpanded: boolean;
  showExtensionIcons: boolean;
  extensionToolbarOrder: string[] | null;
  translucentChrome: boolean;
  panelMaterialVersion: number;
  translucentAI: boolean;
  smartTabLabels: boolean;
  cloudSync: SyncSettings;
  shortcuts: ShortcutBindings;
  keepPinnedTabsAwake: boolean;
  keepFavoriteTabsAwake: boolean;
  discardExcludedSites: string[];
  discardInactiveTabs: boolean;
  discardAfterMinutes: number;
  searchEngine: string;
  searchEngines: SearchEngine[];
  searchSuggestions: boolean;
  zoom: number;
  spellcheck: boolean;
  spellcheckLanguage: string;
  defaultFontSize: number;
  permissions: 'ask' | 'block';
  allowPopups: boolean;
  activityNotifications: boolean;
  /** AI offers follow-up todos and mentions todos due today when a task is done. */
  aiFollowUps: boolean;
  activityToasts: boolean;
  lowBatteryAlerts: boolean;
  activitySoundName: ActivitySoundName;
  activitySound: boolean;
  askDownloadLocation: boolean;
  downloadDirectory: string;
}
export const defaultPreferences: BrowserPreferences = {
  workspaceAppearance: emptyWorkspaceAppearance(),
  pageTranslation: { target: 'en', always: {}, never: [] },
  setupCompleted: false,
  startPage:'kudium',
  startPageURL:'',
  spaceFontSize:14,
  showSpaceSuggestions: true,
  spaceBackground:true,
  favoritesLayout: 'auto',
  favoritesLayoutVersion: 1,
  linkRoutingRules: [],
  systemSpaceRetentionDays: 14,
  advanced: defaultAdvanced,
  automaticallyDownloadUpdates: true,
  automaticallyInstallUpdates: true,
  shareUsageDiagnostics: false,
  usageDiagnosticsConsentVersion: 0,
  writeBrowserInstructions: true,
  auditRetentionDays: 90,
  activityRetentionDays: 30,
  noteRetentionDays: 0,
  tabDisplayMode: 'horizontal',
  tabOverflowMode: 'scroll',
  horizontalTabPreviews: false,
  hoverTabPreviews: false,
  folderHoverPreviews: true,
  nestedLinkTabs: true,
  automaticPictureInPicture: false,
  showUnpinnedGroups: false,
  autoCollapseGroups: 'after-inactivity',
  autoCollapseGroupsAfterMinutes: 60,
  quickTabsClose: '12h',
  quickTabsCloseAfterMinutes: 720,
  addressBarPlacement: 'page',
  personalDataAutofill: true,
  personalDataAutofillOnFocus: true,
  personalDataAutofillExcludedSites: [],
  personalDataAutofillPositions: {},
  personalDataAutofillPopupPositions: {},
  addressBarFullUrl: false,
  showLinkPreview: true,
  addressBarExtensionsExpanded: true,
  showExtensionIcons: true,
  extensionToolbarOrder: null,
  translucentChrome: true,
  panelMaterialVersion: 1,
  translucentAI: true,
  smartTabLabels: true,
  cloudSync: defaultSyncSettings(),
  shortcuts: defaultShortcuts,
  keepPinnedTabsAwake: false,
  keepFavoriteTabsAwake: false,
  discardExcludedSites: [],
  discardInactiveTabs: true,
  discardAfterMinutes: 60,
  searchEngine: 'duckduckgo',
  searchEngines: defaultSearchEngines,
  searchSuggestions: true,
  zoom: 1,
  spellcheck: true,
  spellcheckLanguage: '',
  defaultFontSize: 16,
  permissions: 'ask',
  allowPopups: true,
  activityNotifications: false,
  aiFollowUps: true,
  activityToasts: false,
  lowBatteryAlerts: true,
  activitySoundName: 'system',
  activitySound: false,
  askDownloadLocation: true,
  downloadDirectory: '',
};
export interface PreferenceControl {
  key: keyof BrowserPreferences;
  section: string;
  title: string;
  description: string;
  kind: 'select' | 'toggle' | 'number' | 'text';
  min?: number;
  max?: number;
  options?: { label: string; value: string | number }[];
}
export const preferenceControls: PreferenceControl[] = [
  {key:'startPage',section:'appearance',title:'Start page',description:'Shown when no group is active and in about:blank tabs.',kind:'select',options:[{label:'Kudium',value:'kudium'},{label:'Blank',value:'blank'},{label:'Custom website',value:'custom'}]},
  {key:'startPageURL',section:'appearance',title:'Custom start page URL',description:'An HTTP or HTTPS address. Used when Start page is set to Custom website.',kind:'text'},
  {key:'spaceFontSize',section:'appearance',title:'Space text size',description:'Size of collection names, group names and tabs in the space sidebar.',kind:'number',min:11,max:20},
  {key:'showSpaceSuggestions',section:'appearance',title:'Space suggestions',description:'Show Today tasks and discovery suggestions above the space footer.',kind:'toggle'},
  {key:'spaceBackground',section:'appearance',title:'Space container background',description:'Show the background behind space content. Turn off for a lighter sidebar.',kind:'toggle'},
  {key:'favoritesLayout',section:'appearance',title:'Sidebar layout',description:'Default for spaces. Automatic switches between icons and a list. Group View shows groups beside their tabs.',kind:'select',options:[...layoutOptions]},
  {
    key: 'automaticPictureInPicture', section: 'websites',
    title: 'Automatic picture in picture',
    description: 'Pop out playing video when you switch tabs. Return to the tab to close the automatic player. Muted loops are excluded.',
    kind: 'toggle',
  },
  {
    key: 'personalDataAutofill',
    section: 'passwords',
    title: 'Show Personal Data autofill',
    description: 'Offer saved profile values in website fields. Filling is manual and never submits the form.',
    kind: 'toggle',
  },
  {
    key: 'personalDataAutofillOnFocus', section: 'passwords',
    title: 'Open suggestions on focus',
    description: 'Automatically show saved-data suggestions when you focus a recognized field. Autofill buttons remain available when this is off.',
    kind: 'toggle',
  },
  {
    key: 'systemSpaceRetentionDays',
    section: 'privacy',
    title: 'Clear old history, downloads and archive',
    description:
      'Your files, active downloads, protected groups and website logins are kept. AI downloads expire separately under Storage.',
    kind: 'select',
    options: [
      { label: 'After 14 days', value: 14 },
      { label: 'After 30 days', value: 30 },
      { label: 'After 90 days', value: 90 },
      { label: 'Never', value: 0 },
    ],
  },
  {
    key: 'activityRetentionDays',
    section: 'privacy',
    title: 'Clear old activity',
    description:
      'Removes older updates from the Activity panel, read or unread. The pages and notes they link to are kept.',
    kind: 'select',
    options: [
      { label: 'After 7 days', value: 7 },
      { label: 'After 30 days', value: 30 },
      { label: 'After 90 days', value: 90 },
      { label: 'Never', value: 0 },
    ],
  },
  {
    key: 'auditRetentionDays',
    section: 'privacy',
    title: 'Clear old AI logs',
    description:
      'Removes older AI activity and the AI run log you can export from External AI. Your chats are kept.',
    kind: 'select',
    options: [
      { label: 'After 7 days', value: 7 },
      { label: 'After 30 days', value: 30 },
      { label: 'After 90 days', value: 90 },
      { label: 'After 1 year', value: 365 },
      { label: 'Never', value: 0 },
    ],
  },
  {
    key: 'noteRetentionDays',
    section: 'privacy',
    title: 'Clear old notes',
    description:
      'Permanently deletes notes you have not opened or changed for this long. Notes with to-dos and notes that are pinned, unread or locked are kept.',
    kind: 'select',
    options: [
      { label: 'After 90 days', value: 90 },
      { label: 'After 6 months', value: 180 },
      { label: 'After 1 year', value: 365 },
      { label: 'Never', value: 0 },
    ],
  },

  {
    key: 'aiFollowUps',
    section: 'ai',
    title: 'Follow-ups and Today',
    description:
      'When a task needs checking later, AI offers a todo you can add with one click. When it finishes, it may mention one todo due today it could help with. It never adds or changes todos without you.',
    kind: 'toggle',
  },
  {
    key: 'writeBrowserInstructions',
    section: 'ai',
    title: 'Project browser instructions',
    description:
      'Add BROWSER.md and a reference in AGENTS.md when linking a project. Contains connection instructions and group context, never credentials. Turning this off stops future updates; existing files are kept.',
    kind: 'toggle',
  },
  {
    key: 'automaticallyDownloadUpdates',
    section: 'updates',
    title: 'Automatically download updates',
    description:
      'Download new versions in the background. Turn this off to choose when to download from the sidebar banner.',
    kind: 'toggle',
  },
  {
    key: 'automaticallyInstallUpdates',
    section: 'updates',
    title: 'Install downloaded updates when I quit',
    description:
      'Install a ready update when you quit the browser. Your browsing is never interrupted by an automatic restart. Turn this off to install only when you choose Restart to update.',
    kind: 'toggle',
  },
  {
    key: 'shareUsageDiagnostics',
    section: 'privacy',
    title: 'Share usage and diagnostics',
    description:
      'Help improve Kudium with anonymous feature usage and error types through PostHog. Website content, chats, file paths and credentials are never included.',
    kind: 'toggle',
  },
  {
    key: 'showUnpinnedGroups',
    section: 'appearance',
    title: 'Unpinned groups',
    description:
      'Show a separate section below pinned groups. When off, all groups appear together above the divider.',
    kind: 'toggle',
  },
  { key: 'autoCollapseGroups', section: 'appearance', title: 'Auto-collapse inactive groups', description: 'Keep the sidebar tidy. Tabs stay loaded, and active groups stay open.', kind: 'select', options: [{label:'After inactivity',value:'after-inactivity'},{label:'End of day',value:'end-of-day'},{label:'Never',value:'never'}] },
  { key: 'quickTabsClose', section: 'appearance', title: 'Close quick tabs', description: 'Quick tabs share one login and stay open after you quit. They close after this long unused, and are never synced.', kind: 'select', options: [{label:'After 1 hour unused',value:'1h'},{label:'After 12 hours unused',value:'12h'},{label:'After 1 day unused',value:'1d'},{label:'After 1 week unused',value:'1w'},{label:'Custom',value:'custom'},{label:'Never',value:'never'}] },
  { key: 'quickTabsCloseAfterMinutes', section: 'appearance', title: 'Quick tab duration', description: 'Minutes unused before a quick tab closes.', kind: 'number', min: 1, max: 43200 },
  { key: 'autoCollapseGroupsAfterMinutes', section: 'appearance', title: 'Inactive group duration', description: 'Minutes before an inactive group collapses.', kind: 'number', min: 1, max: 10080 },
  {
    key: 'showLinkPreview',
    section: 'appearance',
    title: 'Link URL preview',
    description: 'Show the full destination URL at the bottom of the webpage when hovering over a link.',
    kind: 'toggle',
  },
  {
    key: 'tabDisplayMode',
    section: 'appearance',
    title: 'Group tab display',
    description:
      'Show a horizontal tab strip with or without a popup on hover, or show only a popup on hover or click. Popups show the group name, AI reference and tabs. In popup modes, use the right arrow key to open a popup from the keyboard.',
    kind: 'select',
    options: [
      { label: 'Horizontal tab strip', value: 'horizontal-only' },
      { label: 'Horizontal tab strip + popup on hover', value: 'horizontal' },
      { label: 'Popup on hover', value: 'hover' },
      { label: 'Popup on click', value: 'click' },
    ],
  },
  {
    key: 'tabOverflowMode',
    section: 'appearance',
    title: 'Horizontal tab overflow',
    description:
      'Choose how to access tabs that do not fit in the horizontal strip.',
    kind: 'select',
    options: [
      { label: 'Dropdown', value: 'dropdown' },
      { label: 'Scroll', value: 'scroll' },
    ],
  },
  {
    key: 'horizontalTabPreviews',
    section: 'appearance',
    title: 'Preview tabs',
    description: 'Show cached page thumbnails in the horizontal tab strip. Sleeping tabs keep their last preview. Previews stay in memory and are cleared when the browser closes.',
    kind: 'toggle',
  },
  {
    key: 'hoverTabPreviews',
    section: 'appearance',
    title: 'Preview tabs on hover',
    description: 'Show a cached page preview when hovering over horizontal or vertical tabs. Unvisited tabs show their icon; previews never wake a sleeping page.',
    kind: 'toggle',
  },
  {
    key: 'nestedLinkTabs',
    section: 'appearance',
    title: 'Nest opened links',
    description: 'Keep opened links under their original tab in folder groups, using a single nesting level.',
    kind: 'toggle',
  },
  {
    key: 'folderHoverPreviews',
    section: 'appearance',
    title: 'Preview closed collections on hover',
    description:
      'Browse groups in a closed collection without expanding it. Click the collection to expand it normally.',
    kind: 'toggle',
  },
  {
    key: 'addressBarPlacement',
    section: 'appearance',
    title: 'Address bar position',
    description:
      'Show the address bar on each page, in the sidebar or above the tabs.',
    kind: 'select',
    options: [
      { label: 'Page header', value: 'page' },
      { label: 'Sidebar', value: 'sidebar' },
      { label: 'Header above tabs', value: 'header' },
    ],
  },
  {
    key: 'addressBarFullUrl',
    section: 'appearance',
    title: 'Show full URL',
    description: 'Show the complete website address instead of only its domain.',
    kind: 'toggle',
  },
  {
    key: 'addressBarExtensionsExpanded',
    section: 'appearance',
    title: 'Expand address bar extensions',
    description:
      'Show pinned extensions and the Extensions picker inside the address bar. You can also toggle this beside Site settings.',
    kind: 'toggle',
  },
  {
    key: 'showExtensionIcons',
    section: 'appearance',
    title: 'Show pinned extension icons',
    description:
      'Pin icons from the Extensions picker and reorder them in Manage extensions. The Extensions button stays available when icons are hidden.',
    kind: 'toggle',
  },
  {
    key: 'translucentChrome',
    section: 'appearance',
    title: 'Glassy sidebar and frame',
    description:
      'Blend the sidebar and frame with the desktop on macOS. Reduce Transparency and Increase Contrast use solid backgrounds automatically.',
    kind: 'toggle',
  },
  {
    key: 'translucentAI',
    section: 'appearance',
    title: 'Glassy panels',
    description:
      'Let the space background show through panels. Desktop blending on macOS requires Glassy sidebar and frame. Accessibility settings use solid backgrounds.',
    kind: 'toggle',
  },
  {
    key: 'smartTabLabels',
    section: 'appearance',
    title: 'Smart tab customizations',
    description:
      'Show distinguishing title text or URL paths for similar tabs. Your custom tab names stay unchanged. Full titles remain available on hover.',
    kind: 'toggle',
  },
  {
    key: 'discardInactiveTabs',
    section: 'performance',
    title: 'Save memory with sleeping tabs',
    description:
      'Unload long-idle hidden pages. Tabs stay saved and reload when selected. Editors, media, downloads and pages with unload warnings are protected.',
    kind: 'toggle',
  },
  {
    key: 'lowBatteryAlerts',
    section: 'performance',
    title: 'Low battery alerts',
    description: 'Show a browser toast at 20% battery or below while unplugged. Hook-created toasts remain available.',
    kind: 'toggle',
  },
  {
    key: 'discardAfterMinutes',
    section: 'performance',
    title: 'Put inactive tabs to sleep after',
    description:
      'Enter 1–1440 minutes. Only hidden tabs are eligible; visible split-view panes stay loaded.',
    kind: 'number',
    min: 1,
    max: 1440,
  },
  {
    key: 'keepPinnedTabsAwake',
    section: 'performance',
    title: 'Keep pinned tabs awake',
    description: 'Pinned groups and tabs will not be put to sleep.',
    kind: 'toggle',
  },
  {
    key: 'keepFavoriteTabsAwake',
    section: 'performance',
    title: 'Keep favorite tabs awake',
    description: 'Favorite tabs will not be put to sleep.',
    kind: 'toggle',
  },
  {
    key: 'searchEngine',
    section: 'search',
    title: 'Default search engine',
    description: 'Used when you enter a search in the address bar.',
    kind: 'select',
    options: [
      { label: 'DuckDuckGo', value: 'duckduckgo' },
      { label: 'Google', value: 'google' },
      { label: 'Bing', value: 'bing' },
    ],
  },
  {
    key: 'searchSuggestions',
    section: 'search',
    title: 'Search suggestions',
    description:
      'Suggest searches as you type. Your text is sent to the search engine you are using, without cookies. Website addresses, emails, long numbers and private windows are never sent. Works with DuckDuckGo, Google, Bing, Brave, Ecosia, YouTube and Wikipedia.',
    kind: 'toggle',
  },
  {
    key: 'zoom',
    section: 'appearance',
    title: 'Default page zoom',
    description:
      'Applies to all website views. Individual pages can still be zoomed with keyboard shortcuts.',
    kind: 'select',
    options: [0.75, 0.9, 1, 1.1, 1.25, 1.5, 2].map((value) => ({
      label: `${Math.round(value * 100)}%`,
      value,
    })),
  },
  {
    key: 'defaultFontSize',
    section: 'appearance',
    title: 'Default font size',
    description:
      'For websites without their own font size. Applies to newly opened browser views.',
    kind: 'select',
    options: [12, 14, 16, 18, 20, 24].map((value) => ({
      label: `${value}px`,
      value,
    })),
  },
  {
    key: 'permissions',
    section: 'privacy',
    title: 'Website permissions',
    description:
      'Control requests for camera, microphone, location, notifications and other device access.',
    kind: 'select',
    options: [
      { label: 'Ask every time', value: 'ask' },
      { label: 'Block all requests', value: 'block' },
    ],
  },
  {
    key: 'allowPopups',
    section: 'privacy',
    title: 'Allow sites to open tabs',
    description: 'Open website popups in tabs within the current group.',
    kind: 'toggle',
  },
  {
    key: 'spellcheck',
    section: 'languages',
    title: 'Spell checking',
    description: 'Check spelling as you type on websites.',
    kind: 'toggle',
  },
  {
    key: 'askDownloadLocation',
    section: 'downloads',
    title: 'Ask where to save each file',
    description: 'Show a native save dialog before downloading.',
    kind: 'toggle',
  },
];
export interface PreferenceProfile {
  id: string;
  name: string;
  extensions: number;
  persistent?: boolean;
  groups?: string[];
  storageId?: string;
}
export interface PreferenceInfo {
  defaultBrowser?: boolean;
  platform?: string;
  openAtLogin?: boolean;
  systemSetupAvailable?: boolean;
  extensionCatalog?: { id: string; name: string }[];
  profiles: PreferenceProfile[];
  languages: string[];
  versions: { kudiumbrowser: string; engine: string; chromium: string };
}
export type PreferenceAction =
  | 'protection-status'
  | 'update-protection'
  | 'network-test'
  | 'connection-check'
  | 'network-log-start'
  | 'network-log-stop'
  | 'storage-info'
  | 'storage-list'
  | 'storage-clear'
  | 'storage-site'
  | 'performance-info'
  | 'set-default-browser'
  | 'enable-open-at-login'
  | 'reveal-app-for-dock'
  | 'sync-status'
  | 'shortcut-capture-start'
  | 'shortcut-capture-end'
  | 'info'
  | 'choose-download-directory'
  | 'open-download-directory'
  | 'clear-cache'
  | 'clear-data'
  | 'devtools'
  | 'extensions'
  | 'store'
  | 'bitwarden'
  | 'reveal-config'
  | 'reset';
