import type { Session } from 'electron';

// Share server instructions across AI controllers using the same login session.
// Keep only origins and deadlines. Manual requests never pass through check().
type Limit = { until: number; reason: string };
type Site = { limit?: Limit; failures: number[] };
const sessions = new WeakMap<Session, Map<string, Site>>();
const windowMs = 60_000;

function origin(url: string) {
  try {
    const target = new URL(url);
    return /^https?:$/.test(target.protocol) ? target.origin : undefined;
  } catch {
    return undefined;
  }
}

function retryDeadline(raw: string | undefined, now: number) {
  const value = raw?.trim();
  if (!value) return undefined;
  const until = /^\d+$/.test(value)
    ? now + Number(value) * 1000
    : /GMT$/i.test(value)
      ? Date.parse(value)
      : NaN;
  return Number.isFinite(until) && until >= now && until <= 8.64e15
    ? until
    : undefined;
}

export function recordAISiteResponse(
  session: Session,
  details: {
    url: string;
    method: string;
    resourceType: string;
    statusCode?: number;
    responseHeaders?: Record<string, string[]>;
  },
  now = Date.now(),
) {
  if (!['mainFrame', 'subFrame', 'xhr'].includes(details.resourceType)) return;
  const status = details.statusCode || 0;
  const submission = /^(POST|PUT|PATCH|DELETE)$/i.test(details.method);
  if (!submission && status !== 429 && status !== 503 && status !== 403) return;
  const key = origin(details.url);
  if (!key) return;
  const retry = Object.entries(details.responseHeaders || {}).find(
    ([name]) => name.toLowerCase() === 'retry-after',
  )?.[1][0];
  const deadline = retryDeadline(retry, now);
  const limited = status === 429 || (status === 503 && deadline !== undefined);
  if (
    !limited &&
    !submission &&
    !(status === 403 && details.resourceType === 'mainFrame')
  )
    return;
  const sites = sessions.get(session) ?? new Map<string, Site>();
  const site: Site = sites.get(key) ?? { failures: [] };
  if (!limited && status >= 200 && status < 400) {
    site.failures = [];
    return;
  }
  site.failures = site.failures.filter((time) => time > now - windowMs);
  let limit: Limit | undefined;
  if (limited || status === 403) {
    limit = { until: deadline ?? now + windowMs, reason: 'HTTP ' + status };
  } else if (submission && (!status || status >= 400)) {
    site.failures.push(now);
    if (site.failures.length >= 2) {
      limit = { until: now + windowMs, reason: 'repeated failed submissions' };
      site.failures = [];
    }
  }
  if (limit && limit.until > (site.limit?.until ?? 0)) site.limit = limit;
  if (sites.size >= 256) {
    for (const [name, entry] of sites) {
      if (
        (entry.limit?.until ?? 0) <= now &&
        !entry.failures.some((time) => time > now - windowMs)
      )
        sites.delete(name);
    }
    if (sites.size >= 256 && !sites.has(key))
      sites.delete(sites.keys().next().value!);
  }
  sites.set(key, site);
  sessions.set(session, sites);
}

export function aiSiteRestriction(
  session: Session,
  url: string,
  now = Date.now(),
) {
  const key = origin(url);
  const limit = key && sessions.get(session)?.get(key)?.limit;
  if (limit && limit.until > now)
    return {
      reason: limit.reason,
      retryAt: new Date(limit.until).toISOString(),
      message:
        'AI actions paused on ' +
        key +
        ' (' +
        limit.reason +
        ') until ' +
        new Date(limit.until).toISOString() +
        '. Do not retry automatically. Check the result before submitting again.',
    };
  return undefined;
}

export function checkAISite(session: Session, url: string, now = Date.now()) {
  const restriction = aiSiteRestriction(session, url, now);
  if (restriction) throw new Error(restriction.message);
}

export const siteActions = new Set([
  'navigate',
  'new_tab',
  'reload',
  'back',
  'forward',
  'click',
  'click_at',
  'double_click',
  'press_key',
  'type',
  'fill_form',
  'select_options',
  'drag',
  'drag_at',
  'evaluate',
  'upload_files',
  'fill_saved_login',
  'fill_personal_data',
  'download_file',
  'hover',
  'scroll',
  'wheel',
]);
