import { randomUUID } from 'node:crypto';
import type { BrowserWindow, WebContents } from 'electron';
import { naturalVoice } from './naturalVoice';
import type { Reading } from '../browser/readAloud';

const sessions = new WeakMap<WebContents, () => void>();
const limit = 200000;

// Runs only after the menu action, in a world separate from site scripts.
export function readablePage(max: number) {
  const root =
    document.querySelector('main,[role="main"]') || document.body;
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        if (node instanceof Element) {
          if (
            node.matches(
              'script,style,noscript,svg,nav,aside,footer,form,input,textarea,select,button,[hidden],[aria-hidden="true"],[contenteditable]:not([contenteditable="false"])',
            )
          )
            return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    },
  );
  let text = '',
    block: Element | null = null;
  for (
    let node = walker.nextNode();
    node && text.length <= max;
    node = walker.nextNode()
  ) {
    const parent = node.parentElement;
    if (
      !parent ||
      !node.textContent?.trim() ||
      !parent.checkVisibility({ visibilityProperty: true })
    )
      continue;
    const next = parent.closest(
      'p,li,h1,h2,h3,h4,h5,h6,blockquote,div,section,tr,pre,figcaption',
    );
    text +=
      (block === next ? ' ' : '\n') +
      node.textContent
        .slice(0, max + 1)
        .replace(/\s+/g, ' ')
        .trim();
    block = next;
  }
  return {
    text: text.trim().slice(0, max + 1),
    lang: document.documentElement.lang.slice(0, 35),
  };
}

export async function readAloud(
  owner: BrowserWindow,
  source: WebContents,
  id: string,
  selection: string,
  valid: () => boolean,
) {
  const host = owner.webContents;
  sessions.get(host)?.();
  const token = randomUUID();
  const active = () =>
    sessions.get(host) === stop &&
    !host.isDestroyed() &&
    !source.isDestroyed() &&
    valid();
  function stop() {
    if (sessions.get(host) !== stop) return;
    sessions.delete(host);
    source.removeListener('did-start-navigation', navigate);
    source.removeListener('destroyed', stop);
    host.removeListener('destroyed', stop);
    if (!host.isDestroyed()) {
      host.ipc.removeHandler('reader-speech');
      host.send('reader-state', { stop: token });
    }
  }
  function navigate(
    _: unknown,
    _url: string,
    _inPlace: boolean,
    main: boolean,
  ) {
    if (main) stop();
  }
  sessions.set(host, stop);
  host.once('destroyed', stop);
  source.once('destroyed', stop);
  source.on('did-start-navigation', navigate);
  host.ipc.handle('reader-speech', (event, key, request) => {
    if (event.senderFrame !== host.mainFrame || key !== token)
      throw Error('Reading session changed.');
    if (request.action === 'stop') {
      stop();
      return;
    }
    if (!active()) throw Error('Reading session ended.');
    return naturalVoice(owner, request, active);
  });
  const reading: Reading = {
    token,
    id,
    title: source.getTitle() || 'Web page',
    selection: !!selection,
    text: '',
    lang: '',
  };
  host.send('reader-state', reading);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const page = selection
      ? { text: selection, lang: '' }
      : await Promise.race([
          source.executeJavaScriptInIsolatedWorld(9876, [
            { code: '(' + readablePage.toString() + ')(' + limit + ')' },
          ]),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error()), 5000);
          }),
        ]);
    reading.text = page.text.slice(0, limit);
    reading.lang = page.lang;
    reading.limited = page.text.length > limit;
    if (!reading.text.trim())
      reading.error = 'No readable text. Try selecting a passage.';
  } catch {
    reading.error = 'Could not read this page. Try selecting text.';
  } finally {
    clearTimeout(timer);
  }
  if (active()) host.send('reader-state', reading);
  else stop();
}
