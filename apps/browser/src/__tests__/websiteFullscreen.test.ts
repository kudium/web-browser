/** @jest-environment node */
import { EventEmitter } from 'events';
import { WebsiteFullscreen, isWebsiteFullscreen } from '../main/websiteFullscreen';

function fixture() {
  let destroyed = false;
  const view = (focused = false) => {
    let bounds = { x: 90, y: 70, width: 600, height: 400 };
    let visible = true;
    let dead = false;
    const contents = Object.assign(new EventEmitter(), { isDestroyed: () => dead, isFocused: () => focused, focus: jest.fn(), executeJavaScript: jest.fn().mockResolvedValue(undefined) });
    return { webContents: contents, getBounds: () => bounds, setBounds: jest.fn(next => { bounds = next; }), getVisible: () => visible, setVisible: jest.fn(next => { visible = next; }), setBorderRadius: jest.fn(), destroy: () => { dead = true; contents.emit('destroyed'); } };
  };
  const page = view(true), sibling = view();
  const children = [sibling, page];
  const window = Object.assign(new EventEmitter(), {
    isDestroyed: () => destroyed, getContentBounds: () => ({ width: 1100, height: 800 }),
    setFullScreen: jest.fn(), contentView: { children, addChildView: jest.fn(child => { const index = children.indexOf(child); if (index !== -1) children.splice(index, 1); children.push(child); }) },
  });
  const changed = jest.fn();
  const controller = new WebsiteFullscreen(changed);
  controller.observe(page as any, () => window as any);
  const enter = () => { controller.prepare(page.webContents as any); window.emit('enter-html-full-screen'); };
  const close = () => { destroyed = true; window.emit('closed'); };
  return { controller, window, page, sibling, changed, enter, close, createView: view };
}

test('presents only the native requesting view and restores retained content without toggling app fullscreen', () => {
  const f = fixture(); f.enter();
  expect(isWebsiteFullscreen(f.window as any)).toBe(true);
  expect(f.page.getBounds()).toEqual({ x: 0, y: 0, width: 1100, height: 800 });
  expect(f.sibling.getVisible()).toBe(false);
  expect(f.page.setBorderRadius).toHaveBeenLastCalledWith(0);
  f.window.emit('leave-html-full-screen');
  expect(f.page.getBounds()).toEqual({ x: 90, y: 70, width: 600, height: 400 });
  expect(f.sibling.getVisible()).toBe(true);
  expect(f.page.setBorderRadius).toHaveBeenLastCalledWith(12);
  expect(f.window.setFullScreen).not.toHaveBeenCalled();
  expect(isWebsiteFullscreen(f.window as any)).toBe(false);
  f.controller.dispose();
});
test('retains fresh normal layout and hides native panes added during fullscreen', () => {
  const f = fixture(); f.enter();
  const next = { x: 120, y: 80, width: 750, height: 500 };
  expect(f.controller.retain(f.window as any, f.page as any, next, true)).toBe(true);
  const additional = f.createView(); f.window.contentView.children.push(additional);
  f.controller.present(f.window as any);
  expect(f.sibling.getVisible()).toBe(false);
  expect(additional.getVisible()).toBe(false);
  expect(f.window.contentView.children.at(-1)).toBe(f.page);
  f.window.emit('leave-html-full-screen');
  expect(f.page.getBounds()).toEqual(next);
  expect(f.window.contentView.children.at(-1)).toBe(additional);
  f.controller.dispose();
});
test('ordinary app fullscreen and an unowned website cannot activate the presentation', () => {
  const f = fixture(); f.page.webContents.isFocused = () => false;
  f.window.emit('enter-full-screen'); f.window.emit('enter-html-full-screen');
  expect(f.controller.active(f.window as any)).toBe(false);
  expect(f.sibling.getVisible()).toBe(true);
  f.controller.dispose();
});
test('main-frame navigation exits fullscreen; subframe and same-document navigation do not', () => {
  const f = fixture(); f.enter();
  f.page.webContents.emit('did-start-navigation', {}, 'https://example.com', false, false);
  f.page.webContents.emit('did-start-navigation', {}, 'https://example.com/#a', true, true);
  expect(f.controller.active(f.window as any)).toBe(true);
  f.page.webContents.emit('did-start-navigation', {}, 'https://other.example', false, true);
  expect(f.controller.active(f.window as any)).toBe(false);
  expect(f.page.webContents.executeJavaScript).toHaveBeenCalledTimes(1);
  expect(f.sibling.getVisible()).toBe(true);
  f.controller.dispose();
});
test('destroyed contents and closed windows release fullscreen state without native calls on dead objects', () => {
  const f = fixture(); f.enter(); f.page.destroy();
  expect(f.controller.active(f.window as any)).toBe(false);
  expect(f.page.webContents.executeJavaScript).not.toHaveBeenCalled();
  expect(f.sibling.getVisible()).toBe(true);
  expect(f.page.webContents.listenerCount('did-start-navigation')).toBe(0);
  f.controller.dispose();
  const closed = fixture(); closed.enter(); closed.close();
  expect(isWebsiteFullscreen(closed.window as any)).toBe(false);
  expect(closed.window.listenerCount('resize')).toBe(0);
  closed.controller.dispose();
});
