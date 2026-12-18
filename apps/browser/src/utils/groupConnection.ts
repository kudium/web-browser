import type {
  AdvancedPreferences,
  InsecurePages,
  ProxyPreference,
} from '../browser/advancedPreferences';
import { defaultProxy, validateProxy } from '../browser/advancedPreferences';

/** Unsaved changes for one login. `null` returns to the browser default. */
export interface ConnectionEdit {
  proxy?: ProxyPreference | null;
  insecurePages?: InsecurePages | null;
}
export function groupConnection(
  preferences: AdvancedPreferences,
  profile: string,
  edit: ConnectionEdit = {}
) {
  return {
    proxy:
      edit.proxy === undefined
        ? preferences.profileProxies[profile] || null
        : edit.proxy,
    insecurePages:
      edit.insecurePages === undefined
        ? preferences.profileInsecurePages[profile] || null
        : edit.insecurePages,
  };
}
export function checkConnectionEdit(edit?: ConnectionEdit) {
  if (edit?.proxy?.mode === 'fixed_servers' && !edit.proxy.rules.trim())
    throw new Error('Enter a proxy server, such as socks5://127.0.0.1:1080.');
  if (edit?.proxy) validateProxy(edit.proxy);
}
/** Apply one login's changes without touching other logins or settings. */
export function applyConnectionEdit(
  preferences: AdvancedPreferences,
  profile: string,
  edit: ConnectionEdit
): AdvancedPreferences {
  const profileProxies = { ...preferences.profileProxies };
  const profileInsecurePages = { ...preferences.profileInsecurePages };
  if (edit.proxy) profileProxies[profile] = validateProxy(edit.proxy);
  else if (edit.proxy === null) delete profileProxies[profile];
  if (edit.insecurePages) profileInsecurePages[profile] = edit.insecurePages;
  else if (edit.insecurePages === null) delete profileInsecurePages[profile];
  return { ...preferences, profileProxies, profileInsecurePages };
}
export const customProxy = (current: ProxyPreference | null) => ({
  ...(current || defaultProxy),
  mode: 'fixed_servers' as const,
});
