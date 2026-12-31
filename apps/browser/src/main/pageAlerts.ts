import type { BrowserWindow, WebContents, IpcMainEvent } from 'electron';
import { dismissAppToast, showAppToast } from './appToast';

const calendar = 'https://calendar.google.com';

export function calendarStart(message: string, now: number) {
  const time =
    /\bis starting at\s+(\d{1,2})(?::([0-5]\d))?\s*([ap]m)?\.?\s*$/i.exec(
      message.split('\n')[0],
    );
  if (!time) return undefined;
  let hour = Number(time[1]);
  if (time[3]) {
    if (!hour || hour > 12) return undefined;
    hour = (hour % 12) + (time[3].toLowerCase() === 'pm' ? 12 : 0);
  } else if (hour > 23 || !time[2]) return undefined;
  const start = new Date(now);
  start.setHours(hour, Number(time[2] || 0), 0, 0);
  if (start.getTime() < now - 12 * 3600000) start.setDate(start.getDate() + 1);
  const delay = start.getTime() - now;
  // Ignore stale alerts and avoid repeating a notification already at start.
  return delay > 15000 && delay <= 12 * 3600000 ? start.getTime() : undefined;
}

export function alertLinks(origin: string, message: string, links: unknown) {
  const urls =
    message
      .match(/https?:\/\/[^\s<>"']+/gi)
      ?.map((url) => url.replace(/[.,;)]+$/, '')) || [];
  if (origin === calendar && Array.isArray(links))
    urls.push(...links.slice(0, 12));
  const events = new Set<string>();
  const meetings = new Set<string>();
  for (const text of urls) {
    if (typeof text !== 'string' || text.length > 4096 || !URL.canParse(text))
      continue;
    const url = new URL(text);
    if (url.username || url.password) continue;
    if (origin !== calendar) {
      if (url.origin === origin) events.add(url.href);
    } else if (
      url.origin === calendar &&
      /^\/calendar\/(?:u\/\d+\/)?(?:r\/)?(?:event(?:edit)?(?:\/[^/]+)?|eventview)(?:\/)?$/.test(
        url.pathname,
      ) &&
      (url.searchParams.get('eid') ||
        /\/event(?:edit)?\/[^/]+$/.test(url.pathname))
    ) {
      events.add(url.href);
    } else if (
      url.origin === 'https://meet.google.com' &&
      /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/.test(url.pathname)
    ) {
      meetings.add(url.href);
    }
  }
  return {
    event: events.size === 1 ? [...events][0] : undefined,
    meeting: meetings.size === 1 ? [...meetings][0] : undefined,
  };
}

type Target = { owner: BrowserWindow; open: (link?: string) => void };

/** Reminders belong to one live document. Never wake a closed or locked tab. */
export function observePageAlerts(
  contents: WebContents,
  resolve: () => Target | undefined,
) {
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  const prefix = `page-alert-${contents.id}-`;
  const ids = new Set<string>();
  let last = -Infinity;
  let count = 0;
  let generation = 0;
  const clear = () => {
    generation += 1;
    last = -Infinity;
    pending.forEach((timer) => clearTimeout(timer));
    pending.clear();
    ids.forEach((id) => dismissAppToast(id));
    ids.clear();
  };
  contents.on('did-navigate', clear);

  const receive = (
    event: IpcMainEvent,
    channel: string,
    message: unknown,
    links: unknown,
  ) => {
    if (
      channel !== 'kudium-page-alert' ||
      event.senderFrame !== contents.mainFrame ||
      typeof message !== 'string' ||
      !message.trim() ||
      message.length > 500
    )
      return;
    const frame = contents.mainFrame;
    const page = contents.getURL();
    if (!/^https?:\/\//i.test(page) || !resolve()) return;
    const { origin, host } = new URL(page);
    const isCalendar = origin === calendar;
    const now = Date.now();
    if (now - last >= 1000) {
      last = now;
      count = 0;
    }
    // Calendar can raise simultaneous reminders for overlapping events.
    count += 1;
    if (count > (isCalendar ? 6 : 1)) return;
    const { event: link, meeting } = alertLinks(origin, message, links);
    const start = isCalendar ? calendarStart(message, now) : undefined;
    const key = message.split('\n')[0];
    const token = generation;
    const current = () =>
      token === generation &&
      !contents.isDestroyed() &&
      contents.mainFrame === frame &&
      contents.getURL().startsWith(origin + '/')
        ? resolve()
        : undefined;
    const show = (starting = false) => {
      const target = current();
      if (!target) return;
      const id = prefix + (isCalendar ? key : 'site');
      // Bound the number of native windows even if a page floods alert().
      if (!ids.has(id) && ids.size >= 3) {
        const first = ids.values().next().value!;
        dismissAppToast(first);
        ids.delete(first);
      }
      ids.add(id);
      const actions = [
        {
          label: isCalendar
            ? link
              ? 'Open event'
              : 'Open Calendar'
            : link
              ? 'Open link'
              : 'Open page',
          run: () => current()?.open(link),
        },
      ];
      if (meeting)
        actions.unshift({
          label: 'Join Meet',
          run: () => current()?.open(meeting),
        });
      void showAppToast(target.owner, {
        id,
        title: isCalendar ? 'Google Calendar' : host.slice(0, 120),
        message: starting
          ? key.replace(/\s+is starting at\s+.+$/i, ' is starting now.')
          : message,
        durationMs: isCalendar ? 15000 : 10000,
        actions,
      }).catch(() => {});
    };
    show();
    if (!start || pending.has(key) || pending.size >= 24) return;
    const timer = setTimeout(() => {
      pending.delete(key);
      if (Date.now() - start < 60000) show(true);
    }, start - now);
    pending.set(key, timer);
  };
  contents.on('ipc-message', receive);
  return () => {
    contents.removeListener('ipc-message', receive);
    contents.removeListener('did-navigate', clear);
    clear();
  };
}
