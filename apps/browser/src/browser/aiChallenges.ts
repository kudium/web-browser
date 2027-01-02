/**
 * Human-verification checks: Cloudflare (full-page checks and Turnstile),
 * reCAPTCHA and hCaptcha. Kudium's AI never clicks or solves them. It reports
 * them and hands off so the person completes the check, then continues.
 *
 * These functions run inside the page through `toString()`, so they must stay
 * self-contained: no imports or outer variables.
 */
export type AIChallenge = {
  provider: 'Cloudflare' | 'reCAPTCHA' | 'hCaptcha';
  /** page: a full-page check; checkbox: a widget in the page; puzzle: an image challenge. */
  kind: 'page' | 'checkbox' | 'puzzle';
  status: 'pending';
  bounds?: { x: number; y: number; width: number; height: number };
  humanAction: string;
};

export const AI_CHALLENGE_HUMAN_ACTION =
  'A human check is waiting. Do not click or solve it. If it does not clear by itself within a few seconds, call hand_off and show the returned tab link so the user can complete it.';

/** Shown with a hand-off for a human check. The check is already focused. */
export const AI_CHALLENGE_HANDOFF_TEXT =
  'The human check on this page is in focus. Press Tab to reach its checkbox, then Space. Puzzles offer an audio option. The AI continues by itself once the check clears.';
/** The same, when the check is not served by a known provider, so the person resumes. */
export const AI_CHALLENGE_MANUAL_HANDOFF_TEXT =
  'The human check on this page is in focus. Press Tab to reach its checkbox, then Space. Puzzles offer an audio option. Choose Resume when you are done.';

/**
 * Origins that serve real human checks. Only frames from these, as Electron's
 * frame tree reports them, let a hand-off end by itself: page markup alone
 * cannot fake a check and then "clear" it to restart the AI.
 */
export function isChallengeProviderOrigin(origin: string) {
  return /^https:\/\/(challenges\.cloudflare\.com|(www\.)?google\.com|(www\.)?recaptcha\.net|([a-z0-9-]+\.)*hcaptcha\.com)$/i.test(origin);
}

/** Returned with reads of pages that are not ready, so the AI waits instead of giving up. */
export const AI_STILL_LOADING_HINT =
  'The page is still loading, so content may be missing. Call wait_until with loadState "load" (or the text you expect), then read again. Do not conclude the page or element is unavailable yet.';
export const AI_LOAD_FAILED_HINT =
  'The page failed to load and the person sees an error page. Reload once; if it fails again, tell the person what failed instead of guessing.';

export const AI_NO_CHANGE_HINT =
  'No change detected in sampled controls yet. Delayed changes are possible. Wait for an expected result or read again before concluding an action succeeded or failed. Do not repeat the same action.';

/** The first pending human check on this page, plus how many there are. */
export function detectAIChallenges(allowed?: (node: Element) => boolean): (AIChallenge & { count: number }) | undefined {
  const action =
    'A human check is waiting. Do not click or solve it. If it does not clear by itself within a few seconds, call hand_off and show the returned tab link so the user can complete it.';
  const box = (element: Element) => {
    if (allowed && !allowed(element)) return undefined;
    const rect = element.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2 || !element.getClientRects().length) return undefined;
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') return undefined;
    return {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  };
  const answered = (name: string, scope: ParentNode = document) =>
    Array.from(scope.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)).some(
      (field) => !!field.value,
    );
  const found: AIChallenge[] = [];
  const add = (challenge: Omit<AIChallenge, 'status' | 'humanAction'>) =>
    found.push({ ...challenge, status: 'pending', humanAction: action });

  // Cloudflare's full-page "Verify you are human" check.
  const text = `${document.title} ${(document.body?.textContent || '').slice(0, 4000)}`;
  const cloudflareHost = window.location.hostname === 'challenges.cloudflare.com';
  const frames = Array.from(document.querySelectorAll('iframe'));
  const host = (frame: HTMLIFrameElement) => {
    try {
      return new URL(frame.src, window.location.href);
    } catch {
      return undefined;
    }
  };
  const cloudflareFrames = frames.filter((frame) => host(frame)?.hostname === 'challenges.cloudflare.com');
  if (
    (cloudflareHost || cloudflareFrames.some((frame) => box(frame))) &&
    /verify you are human|performing security verification|checking your browser|just a moment/i.test(text) &&
    !answered('cf-turnstile-response')
  )
    add({ provider: 'Cloudflare', kind: 'page', bounds: cloudflareFrames.map(box).find(Boolean) });

  // Widgets inside forms. Turnstile draws its frame in a closed shadow root,
  // so its light-DOM container and response field are the reliable signals.
  if (!found.length) {
    document.querySelectorAll('.cf-turnstile, [data-turnstile-sitekey]').forEach((widget) => {
      const bounds = box(widget);
      if (bounds && !answered('cf-turnstile-response', widget)) add({ provider: 'Cloudflare', kind: 'checkbox', bounds });
    });
    cloudflareFrames.forEach((frame) => {
      const bounds = box(frame);
      if (bounds && !frame.closest('.cf-turnstile') && !answered('cf-turnstile-response'))
        add({ provider: 'Cloudflare', kind: 'checkbox', bounds });
    });
  }
  frames.forEach((frame) => {
    const url = host(frame);
    const bounds = url && box(frame);
    if (!url || !bounds) return;
    if (/^(www\.)?(google\.com|recaptcha\.net)$/.test(url.hostname) && /^\/recaptcha\//.test(url.pathname)) {
      if (/\/anchor/.test(url.pathname) && !answered('g-recaptcha-response'))
        add({ provider: 'reCAPTCHA', kind: 'checkbox', bounds });
      else if (/\/bframe/.test(url.pathname)) add({ provider: 'reCAPTCHA', kind: 'puzzle', bounds });
    }
    if (/(^|\.)hcaptcha\.com$/.test(url.hostname)) {
      const challenge = /frame=challenge/.test(url.hash);
      if (challenge) add({ provider: 'hCaptcha', kind: 'puzzle', bounds });
      else if (!answered('h-captcha-response')) add({ provider: 'hCaptcha', kind: 'checkbox', bounds });
    }
  });
  if (!found.length) return undefined;
  // An open image puzzle is what the person must deal with first.
  const first = found.find((challenge) => challenge.kind === 'puzzle') || found[0];
  return { ...first, count: found.length };
}

/**
 * Visible frames from other websites, whose content the page reader cannot
 * see. Listed by origin and position so the AI knows something is there.
 */
export function listAIEmbeddedFrames(allowed?: (node: Element) => boolean) {
  const frames: { origin: string; bounds: { x: number; y: number; width: number; height: number } }[] = [];
  for (const frame of Array.from(document.querySelectorAll('iframe'))) {
    if (frames.length >= 10) break;
    if (allowed && !allowed(frame)) continue;
    let origin: string;
    try {
      origin = new URL(frame.src, window.location.href).origin;
    } catch {
      continue;
    }
    if (origin === window.location.origin || origin === 'null') continue;
    const rect = frame.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2 || !frame.getClientRects().length) continue;
    frames.push({
      origin,
      bounds: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
    });
  }
  return frames;
}

/**
 * Bring a waiting check into view and move keyboard focus to it, so the person
 * can complete it with one key press. Only scrolls and focuses: it never
 * clicks or reads inside the check.
 */
export function focusAIChallenge() {
  const frames = Array.from(document.querySelectorAll<HTMLIFrameElement>('iframe'));
  const shown = (frame: HTMLIFrameElement) => {
    const rect = frame.getBoundingClientRect();
    return rect.width > 1 && rect.height > 1 && rect.bottom > 0 && rect.right > 0 && getComputedStyle(frame).visibility !== 'hidden';
  };
  // An open puzzle takes priority over its checkbox.
  const puzzle = frames.find((frame) => shown(frame) && (/\/recaptcha\/.*\/bframe/.test(frame.src) || (/hcaptcha\.com/.test(frame.src) && /#frame=challenge/.test(frame.src))));
  const target =
    puzzle ||
    document.querySelector<HTMLElement>('.cf-turnstile, [data-turnstile-sitekey]') ||
    frames.find((frame) =>
      /challenges\.cloudflare\.com|\/recaptcha\/.*\/anchor|hcaptcha\.com/.test(frame.src),
    );
  if (!target) return false;
  target.scrollIntoView({ block: 'center', inline: 'nearest' });
  const frame = target instanceof HTMLIFrameElement ? target : target.querySelector('iframe');
  (frame || target).focus?.({ preventScroll: true });
  return true;
}
