// Serialized into the page preload. Only the one-way alert is replaced.
// The isolated world owns IPC and reads Calendar links only on a reminder.
export function installPageAlerts(send: (message: string) => void) {
  const original = window.alert.bind(window);
  window.alert = function alert(message?: unknown) {
    const text = arguments.length ? String(message) : '';
    if (!text.trim() || text.length > 500) return original(text);
    send(text);
  };
}

export function calendarLinks(message: string, doc: Document) {
  const match = /^(.+?)\s+is starting at\s+/i.exec(message);
  if (!match) return [];
  const normalize = (text: string) =>
    text.replace(/\s+/g, ' ').trim().toLowerCase();
  const title = normalize(match[1]);
  // Calendar can render several occurrences of a recurring meeting. Never
  // pick the first event on the day, or borrow a link from another event.
  const rows = doc.querySelectorAll('[data-eventid], [role="dialog"]');
  if (rows.length > 500) return [];
  const matches: Element[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const labels = [
      row.getAttribute('aria-label') || '',
      row.textContent || '',
    ];
    for (const node of row.querySelectorAll(
      '[role="heading"],[data-event-title],span',
    ))
      labels.push(node.textContent || '');
    if (labels.some((label) => normalize(label) === title)) matches.push(row);
    if (matches.length > 1) return [];
  }
  if (matches.length !== 1) return [];
  const row = matches[0];
  const links = Array.from(
    row.querySelectorAll<HTMLAnchorElement>('a[href]'),
    (node) => node.href,
  );
  if (row.matches('a[href]')) links.push((row as HTMLAnchorElement).href);
  const id = row.getAttribute('data-eventid');
  // Google Calendar's eid encodes both the event and calendar identifiers.
  const hasEventLink = links.some(
    (link) =>
      link.startsWith(doc.location.origin + '/calendar/') &&
      link.includes('/event'),
  );
  if (!hasEventLink && id && /^[\w-]{10,1024}={0,2}$/.test(id)) {
    try {
      if (
        /^\S+ \S+@\S+$/.test(atob(id.replace(/-/g, '+').replace(/_/g, '/')))
      ) {
        const account =
          /^\/calendar\/u\/\d+\//.exec(doc.location.pathname)?.[0] ||
          '/calendar/';
        links.push(
          doc.location.origin + account + 'event?eid=' + encodeURIComponent(id),
        );
      }
    } catch {
      /* An opaque identifier is not an event URL. */
    }
  }
  return links.filter((link) => link.length <= 4096).slice(0, 12);
}
