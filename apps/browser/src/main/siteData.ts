import type { Session } from 'electron';
import { stopSessionNotifications } from './backgroundNotifications';
import { websitePush } from './webPush';
import { installedExtensionOrigins } from './extensions';

/** Clear website logins/storage without erasing installed extensions' storage. */
export function clearSessionSiteData(browserSession: Session) {
  stopSessionNotifications(browserSession);
  websitePush?.clear(browserSession);
  return browserSession.clearData({
    dataTypes: ['cookies', 'localStorage', 'indexedDB', 'serviceWorkers'],
    excludeOrigins: installedExtensionOrigins(),
  });
}
