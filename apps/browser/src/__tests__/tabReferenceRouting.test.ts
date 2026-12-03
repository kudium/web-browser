/** @jest-environment node */
import { EventEmitter } from 'events';
import { openTabReference, registerTabReferences } from '../main/tabReferences';
import type { BrowserWindow } from 'electron';
const windowFixture = () => Object.assign(new EventEmitter(), { isDestroyed: jest.fn(() => false), isMinimized: () => true, restore: jest.fn(), show: jest.fn(), focus: jest.fn(), webContents: { send: jest.fn() } });
it('focuses the existing owner, selects without navigation, and cleans up closed windows', () => {
  const host = windowFixture(), owner = windowFixture();
  registerTabReferences(host as unknown as BrowserWindow, () => [{ id:'one',sessionId:'work',name:'One',url:'https://example.org',icon:'' }], () => owner as unknown as BrowserWindow);
  const link = 'kudium://tab/one?group=work&space=default';
  expect(openTabReference(link)).toBe(true);
  expect(owner.restore).toHaveBeenCalled();
  expect(owner.webContents.send).toHaveBeenCalledWith('browser-tab-request', { action:'select',id:'one' });
  host.emit('closed'); owner.webContents.send.mockClear();
  expect(openTabReference(link, owner as unknown as BrowserWindow)).toBe(true);
  expect(owner.webContents.send).toHaveBeenCalledWith('browser-tab-request', { action:'open-reference',url:link });
  owner.webContents.send.mockClear();
  expect(openTabReference('kudium://delete/one', owner as unknown as BrowserWindow)).toBe(false);
  expect(owner.webContents.send).not.toHaveBeenCalled();
});
