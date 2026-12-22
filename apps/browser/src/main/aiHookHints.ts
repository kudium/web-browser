import type { AIHookHint } from '../browser/hookSession';
import type { IApp } from '../types';
import { loginProfileKey } from '../utils/groups';
import { effectiveHookConfig } from './globalHooks';
import { getSiteSettings, siteOrigin } from './siteSettings';

// Read only names and identifiers. Sending code requires the existing hook tools.
function savedHints(profile: string, origin: string) {
  const saved = getSiteSettings(profile, origin).developer;
  const hints: AIHookHint[] = [];
  if (!saved) return hints;
  if (saved.before || saved.after || saved.css || saved.actions?.length)
    hints.push({
      id: '',
      name: saved.name || 'Default hook',
      inactive: !saved.enabled || saved.defaultEnabled === false,
    });
  for (const hook of saved.hooks || [])
    hints.push({
      id: hook.id,
      name: hook.name,
      path: hook.path,
      inactive: !saved.enabled || !hook.enabled,
    });
  return hints;
}

export function pageHookHints(
  profile: string,
  url: string,
  draft?: { id: string; name: string },
) {
  const origin = siteOrigin(url);
  if (!origin) return [];
  const config = effectiveHookConfig(profile, url);
  const hooks = new Map<string, AIHookHint>();
  if (draft) hooks.set(draft.id, { ...draft, editing: true });
  for (const hook of config.hooks || []) {
    if (!hooks.has(hook.id))
      hooks.set(hook.id, {
        id: hook.id,
        name: hook.name,
        global: hook.id.startsWith('global:'),
        path: hook.path,
      });
  }
  for (const hook of savedHints(profile, origin)) {
    if (!hooks.has(hook.id))
      hooks.set(hook.id, { ...hook, inactive: !!hook.id || hook.inactive });
  }
  return [...hooks.values()];
}

// Only an explicit browse request enumerates other unlocked tabs in the chat scope.
// Never wake a background tab or request its page content.
export function otherHookHints(tabs: IApp[], focused?: string) {
  const seen = new Set<string>();
  const result: AIHookHint[] = [];
  const current = tabs.find((t) => t.id === focused);
  if (current)
    seen.add(
      JSON.stringify([loginProfileKey(current), siteOrigin(current.url)]),
    );
  for (const tab of tabs) {
    const origin = siteOrigin(tab.url);
    if (!origin || tab.id === focused) continue;
    const profile = loginProfileKey(tab);
    const key = JSON.stringify([profile, origin]);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const hint of savedHints(profile, origin))
      result.push({ ...hint, tabId: tab.id, origin });
  }
  return result;
}
