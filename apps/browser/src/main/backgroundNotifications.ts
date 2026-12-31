import { WebContentsView } from 'electron';
import type { Session, WebContents } from 'electron';
import type { IApp } from '../types';
import { isDisposableProfile, loginProfileKey } from '../utils/groups';
import { isQuickTab } from '../utils/quickTabs';
import { isPrivateSession } from './privateSessions';
import { getSiteSettings, siteOrigin } from './siteSettings';
import { certificateErrorFor } from './websiteCertificates';

// Session permission handlers are shared by all tabs in a login profile.
const restricted = new WeakMap<WebContents, string>();
export const isNotificationPage = (contents: WebContents) =>
  restricted.has(contents);
export function permitsBackgroundRequest(
  contents: WebContents,
  permission: string,
  origin: string,
) {
  const allowed = restricted.get(contents);
  return (
    allowed === undefined ||
    (permission === 'notifications' &&
      allowed === origin &&
      !contents.isDestroyed() &&
      siteOrigin(contents.getURL()) === origin)
  );
}

type Entry = {
  item: IApp;
  session: Session;
  origin: string;
  view?: WebContentsView;
  stop: () => void;
};
const active = new Set<Entry>();
export function stopSessionNotifications(session: Session) {
  active.forEach((entry) => {
    if (entry.session === session) entry.stop();
  });
}

export function supportsBackgroundNotifications(
  item: IApp,
  session: Session,
  origin: string,
) {
  return (
    !isPrivateSession(session) &&
    !isQuickTab(item) &&
    !isDisposableProfile(loginProfileKey(item)) &&
    origin.startsWith('https://') &&
    !certificateErrorFor(session, origin)
  );
}

/** One muted site home page per origin and login, only after an explicit close.
 * Never replay the closed page's path, form, query, or fragment. The original
 * document and its media, hooks, and one-time grants are destroyed normally.
 */
export class BackgroundNotifications {
  private readonly entries = new Set<Entry>();

  constructor(
    private readonly available: (item: IApp) => boolean,
    private readonly hasTab: (
      session: Session,
      origin: string,
      source: WebContents,
    ) => boolean,
  ) {}

  private allowed({ item, session, origin }: Entry) {
    if (
      !this.available(item) ||
      !supportsBackgroundNotifications(item, session, origin)
    )
      return false;
    const site = getSiteSettings(loginProfileKey(item), origin);
    return (
      site.backgroundNotifications && site.permissions.notifications === 'allow'
    );
  }

  stopWhere(matches: (item: IApp) => boolean) {
    this.entries.forEach((entry) => {
      if (matches(entry.item)) entry.stop();
    });
  }

  recheck() {
    this.entries.forEach((entry) => {
      if (!this.allowed(entry)) entry.stop();
    });
  }

  opened(session: Session, url: string) {
    if (!active.size) return;
    const origin = siteOrigin(url);
    active.forEach((entry) => {
      if (entry.session === session && entry.origin === origin) entry.stop();
    });
  }

  prepare(item: IApp, source: WebContents) {
    if (source.isDestroyed()) return undefined;
    const origin = siteOrigin(source.getURL());
    if (!origin) return undefined;
    const { session } = source;
    const entry: Entry = {
      item,
      origin,
      session,
      stop: () => {
        if (!this.entries.delete(entry)) return;
        active.delete(entry);
        const page = entry.view?.webContents;
        if (page && !page.isDestroyed()) {
          restricted.set(page, '');
          page.close({ waitForBeforeUnload: false });
        }
      },
    };
    if (!this.allowed(entry)) return undefined;
    this.entries.add(entry);
    active.add(entry);
    const navigating = (event: Electron.Event & { isMainFrame: boolean }) => {
      if (event.isMainFrame) entry.stop();
    };
    source.on('did-start-navigation', navigating);
    return (closed: boolean) => {
      source.removeListener('did-start-navigation', navigating);
      if (!this.entries.has(entry)) return;
      if (
        !closed ||
        !this.allowed(entry) ||
        this.hasTab(session, origin, source) ||
        [...active].some(
          (other) =>
            other.view && other.session === session && other.origin === origin,
        )
      ) {
        entry.stop();
        return;
      }
      // A background view failure must never interrupt the tab's unload handler.
      try {
        this.start(entry);
      } catch {
        entry.stop();
      }
    };
  }

  private start(entry: Entry) {
    const { origin, session } = entry;
    const view = new WebContentsView({
      webPreferences: {
        session,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        disableDialogs: true,
        focusOnNavigation: false,
        autoplayPolicy: 'document-user-activation-required',
      },
    });
    entry.view = view;
    view.setVisible(false);
    const page = view.webContents;
    restricted.set(page, origin);
    page.setAudioMuted(true);
    page.setWindowOpenHandler(() => ({ action: 'deny' }));
    page.once('destroyed', entry.stop);
    page.once('render-process-gone', entry.stop);
    const guard = (event: Electron.Event, url: string) => {
      if (siteOrigin(url) !== origin) {
        event.preventDefault();
        entry.stop();
      }
    };
    page.on('will-navigate', guard);
    page.on('will-redirect', (event, url) => {
      if (event.isMainFrame) guard(event, url);
    });
    page.on('did-navigate', (_event, url) => {
      if (siteOrigin(url) !== origin) entry.stop();
    });
    page.loadURL(origin + '/').catch(entry.stop);
  }
}
