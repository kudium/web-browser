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

it('focuses the exact requested tab when another tab has the same page open', () => {
  const host = windowFixture(), owner = windowFixture();
  const tabs = ['form:1', 'form:2'].map(id => ({
    id, sessionId: 'orders', spaceId: 'work', name: 'Checkout',
    url: 'https://example.org/order', icon: '',
  }));
  registerTabReferences(host as unknown as BrowserWindow, () => tabs,
    id => (id === 'form:2' ? owner : host) as unknown as BrowserWindow);
  try {
    expect(openTabReference('kudium://tab/form%3A2?group=orders&space=work')).toBe(true);
    expect(owner.focus).toHaveBeenCalledTimes(1);
    expect(owner.webContents.send).toHaveBeenCalledWith('browser-tab-request', {action: 'select', id: 'form:2'});
    expect(host.focus).not.toHaveBeenCalled();
  } finally {
    host.emit('closed');
  }
});
