import type { BrowserWindow, WebContents, IpcMainEvent } from 'electron';
import type { AmbientSample } from '../browser/ambient';

const sessions = new WeakMap<
  BrowserWindow,
  { contents: WebContents; stop: () => void }
>();
const owners = new WeakMap<WebContents, BrowserWindow>();
export function followAmbient(owner: BrowserWindow, contents?: WebContents) {
  const prior = sessions.get(owner);
  if (prior?.contents === contents) return;
  prior?.stop();
  if (!contents || contents.isDestroyed()) return;
  const old = owners.get(contents);
  if (old) sessions.get(old)?.stop();
  let active = false;
  let last = 0;
  function clear() {
    last = 0;
    if (!owner.isDestroyed() && !owner.webContents.isDestroyed())
      owner.webContents.send('ambient-palette', null);
  }
  function update() {
    if (!contents || contents.isDestroyed() || owner.isDestroyed()) return;
    active =
      owner.isVisible() &&
      !owner.isMinimized() &&
      owner.isFocused() &&
      /^https?:/.test(contents.getURL());
    contents.send('ambient-enabled', active);
    if (!active) clear();
  }
  function receive(event: IpcMainEvent, value: AmbientSample | null) {
    if (
      !active ||
      !contents ||
      event.senderFrame !== contents.mainFrame ||
      owner.isDestroyed() ||
      owner.webContents.isDestroyed()
    )
      return;
    if (value === null) {
      clear();
      return;
    }
    if (!value || Date.now() - last < 200) return;
    const { left, center, right } = value;
    if (
      ![left, center, right].every(
        (x) => typeof x === 'string' && /^#[a-f0-9]{6}$/i.test(x),
      )
    )
      return;
    last = Date.now();
    owner.webContents.send('ambient-palette', { left, center, right });
  }
  const lifecycle: NodeJS.EventEmitter = owner;
  const events = [
    'focus',
    'blur',
    'show',
    'hide',
    'minimize',
    'restore',
  ] as const;
  const stop = () => {
    sessions.delete(owner);
    owners.delete(contents);
    events.forEach((name) => lifecycle.removeListener(name, update));
    owner.removeListener('closed', stop);
    contents.removeListener('destroyed', stop);
    contents.removeListener('dom-ready', update);
    contents.removeListener('did-navigate', clear);
    contents.removeListener('render-process-gone', clear);
    if (!contents.isDestroyed()) {
      contents.ipc.removeListener('ambient-palette', receive);
      contents.send('ambient-enabled', false);
    }
    clear();
  };
  sessions.set(owner, { contents, stop });
  owners.set(contents, owner);
  events.forEach((name) => lifecycle.on(name, update));
  owner.once('closed', stop);
  contents.once('destroyed', stop);
  contents.on('did-navigate', clear);
  contents.on('render-process-gone', clear);
  contents.on('dom-ready', update);
  contents.ipc.on('ambient-palette', receive);
  update();
}
