import { session } from 'electron';
import { activitySounds } from '../browser/activitySound';
import {
  BrowserPreferences,
  defaultPreferences,
  preferenceControls,
} from '../browser/preferences';

type Key = keyof BrowserPreferences;

// Only reviewed, reversible settings belong here. A new UI control must not
// silently expose its value (or its previous values) to agents.
const controls = [
  'startPage',
  'startPageURL',
  'spaceFontSize',
  'showSpaceSuggestions',
  'spaceBackground',
  'favoritesLayout',
  'automaticPictureInPicture',
  'aiFollowUps',
  'writeBrowserInstructions',
  'automaticallyDownloadUpdates',
  'automaticallyInstallUpdates',
  'showUnpinnedGroups',
  'autoCollapseGroups',
  'quickTabsClose',
  'quickTabsCloseAfterMinutes',
  'autoCollapseGroupsAfterMinutes',
  'showLinkPreview',
  'tabDisplayMode',
  'tabOverflowMode',
  'horizontalTabPreviews',
  'hoverTabPreviews',
  'nestedLinkTabs',
  'folderHoverPreviews',
  'addressBarPlacement',
  'addressBarFullUrl',
  'addressBarExtensionsExpanded',
  'showExtensionIcons',
  'translucentChrome',
  'translucentAI',
  'smartTabLabels',
  'discardInactiveTabs',
  'lowBatteryAlerts',
  'discardAfterMinutes',
  'keepPinnedTabsAwake',
  'keepFavoriteTabsAwake',
  'searchEngine',
  'searchSuggestions',
  'zoom',
  'defaultFontSize',
  'spellcheck',
  'askDownloadLocation',
] as const satisfies readonly Key[];

const extra = {
  searchEngines: [
    'search',
    'Replace the complete list of 1–50 engines. Each has a unique id, name, HTTP(S) url containing %s and optional unique keyword. Preserve existing entries when adding.',
  ],
  shortcuts: [
    'shortcuts',
    'Action IDs mapped to arrays of key combinations. Patch individual actions.',
  ],
  activitySoundName: ['notifications', 'Notification sound'],
  activitySound: ['notifications', 'Play a sound for notifications'],
  activityNotifications: ['notifications', 'Show system notifications'],
  activityToasts: ['notifications', 'Show in-app notifications'],
  discardExcludedSites: [
    'performance',
    'Up to 100 domains or HTTP(S) addresses to keep awake.',
  ],
  spellcheckLanguage: [
    'languages',
    'Use an installed language or an empty string for the system default.',
  ],
  pageTranslation: [
    'languages',
    'Translation target language, always (source to target language map) and never (excluded origins).',
  ],
  linkRoutingRules: [
    'routing',
    'Up to 100 ordered rules with id, hostname, includeSubdomains, enabled, spaceId and optional groupId.',
  ],
} as const satisfies Partial<Record<Key, readonly [string, string]>>;

export type ConfigKey = (typeof controls)[number] | keyof typeof extra;
export const configKeys: ConfigKey[] = [
  ...controls,
  ...(Object.keys(extra) as (keyof typeof extra)[]),
];
export function isConfigKey(key: string): key is ConfigKey {
  return (configKeys as string[]).includes(key);
}

const byKey = new Map(preferenceControls.map((item) => [item.key, item]));
export function categoryOf(key: ConfigKey) {
  return key in extra
    ? extra[key as keyof typeof extra][0]
    : byKey.get(key)!.section;
}

export function settingSchema(key: ConfigKey, current: BrowserPreferences) {
  const control = byKey.get(key);
  const value = defaultPreferences[key];
  const options =
    key === 'searchEngine'
      ? current.searchEngines.map((engine) => engine.id)
      : key === 'activitySoundName'
        ? Object.keys(activitySounds)
        : key === 'spellcheckLanguage'
          ? ['', ...session.defaultSession.availableSpellCheckerLanguages]
          : control?.options?.map((option) => option.value);
  return {
    category: categoryOf(key),
    type: Array.isArray(value)
      ? 'array'
      : control?.kind === 'number'
        ? 'integer'
        : typeof value,
    default: value,
    description: control?.description ?? extra[key as keyof typeof extra][1],
    ...(options && { enum: options }),
    ...(control?.kind === 'number' && {
      minimum: control.min ?? 1,
      maximum: control.max ?? 1440,
    }),
    ...(key === 'searchEngines' && {
      minItems: 1,
      maxItems: 50,
      items: {
        type: 'object',
        required: ['id', 'name', 'url'],
        properties: {
          id: { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,80}$' },
          name: { type: 'string', minLength: 1, maxLength: 80 },
          url: { type: 'string', maxLength: 2000, pattern: '^https?://.*%s' },
          keyword: { type: 'string', pattern: '^[a-z0-9][a-z0-9_-]{0,31}$' },
        },
      },
    }),
  };
}
