import type { Cookie } from 'electron';
import { cookieBelongsToHost, transferredCookie, registerTabSessionTransfer, reloadSitePages, tabSessionTransferError } from '../main/tabSessionTransfer';
import { ipcMain, webContents } from 'electron';

jest.mock('electron', () => ({ ipcMain: { handle: jest.fn(), removeHandler: jest.fn() }, webContents: { getAllWebContents: jest.fn() } }));
const cookie = (domain: string, hostOnly = false): Cookie => ({domain,hostOnly,name:'login',value:'fictional',sameSite:'strict'});

test('storage errors sent to the renderer never expose native error details or session values', () => {
  expect(tabSessionTransferError(new Error('Native write failed: fictional-secret-cookie')).message).toBe('The website session could not be copied. The tab was not moved.');
  expect(tabSessionTransferError(new Error('The tab or group changed. Try the move again.')).message).toBe('The tab or group changed. Try the move again.');
  expect(tabSessionTransferError(new Error('The website’s stored data could not be read.')).message).toBe('The website’s stored data could not be read.');
});

test('copies matching host and parent-domain cookies without crossing website boundaries', () => {
  expect(cookieBelongsToHost(cookie('.example.com'), 'app.example.com')).toBe(true);
  expect(cookieBelongsToHost(cookie('app.example.com', true), 'app.example.com')).toBe(true);
  expect(cookieBelongsToHost(cookie('example.com', true), 'app.example.com')).toBe(false);
  expect(cookieBelongsToHost(cookie('.other.example.com'), 'app.example.com')).toBe(false);
  expect(cookieBelongsToHost(cookie('.example.com'), 'notexample.com')).toBe(false);
  expect(cookieBelongsToHost(cookie('.evil.com'), 'app.example.com')).toBe(false);
});

test('preserves cookie security, scope, path and expiry without turning host-only cookies into domain cookies', () => {
  expect(transferredCookie({...cookie('.example.com'),secure:true,httpOnly:true,path:'/account',session:false,expirationDate:2000000000})).toEqual({
    url:'https://example.com/account',domain:'.example.com',name:'login',value:'fictional',path:'/account',secure:true,httpOnly:true,sameSite:'strict',expirationDate:2000000000,
  });
  expect(transferredCookie({...cookie('app.example.com',true),session:true,expirationDate:2000000000})).not.toHaveProperty('domain');
  expect(transferredCookie({...cookie('app.example.com',true),session:true,expirationDate:2000000000})).not.toHaveProperty('expirationDate');
});

test('reloads only live pages of the replaced site', () => {
  const target = {}, other = {};
  const page = (url: string, destroyed = false, session = target) => ({ session, getURL: () => url, isDestroyed: () => destroyed, reload: jest.fn() });
  const pages = [page('https://app.example.com/inbox'), page('https://other.example.com/'), page(''), page('https://app.example.com/', true), page('https://app.example.com/', false, other)];
  (webContents.getAllWebContents as jest.Mock).mockReturnValue(pages);
  reloadSitePages(target as any, 'https://app.example.com/account');
  expect(pages.map(p => p.reload.mock.calls.length)).toEqual([1, 0, 0, 0, 0]);
  const blank = page('about:blank');
  (webContents.getAllWebContents as jest.Mock).mockReturnValue([blank]);
  reloadSitePages(target as any, 'about:blank');
  expect(blank.reload).not.toHaveBeenCalled();
});

test('shares one IPC handler, rejects invalid and unowned requests, and removes it when its last owner closes', async () => {
  const first = jest.fn(() => undefined);
  const stopFirst = registerTabSessionTransfer(first);
  const second = jest.fn(() => Promise.resolve({result:'existing' as const}));
  const stopSecond = registerTabSessionTransfer(second);
  expect(ipcMain.handle).toHaveBeenCalledTimes(1);
  const invoke = (ipcMain.handle as jest.Mock).mock.calls[0][1];
  expect(() => invoke({},null,'target')).toThrow('Invalid tab move');
  expect(() => invoke({},'source','target','false')).toThrow('Invalid tab move');
  expect(() => invoke({},'source','target','overwrite')).toThrow('Invalid tab move');
  expect(() => invoke({},'source','target',null)).toThrow('Invalid tab move');
  expect(() => invoke({},'source',undefined,{replace:'https://a.test'})).toThrow('Invalid tab move');
  await invoke({},'source','target',{replace:'https://a.test'});
  expect(second).toHaveBeenLastCalledWith({},'source','target',{replace:'https://a.test'});
  await expect(invoke({},'source','target',false)).resolves.toEqual({result:'existing'});
  expect(second).toHaveBeenLastCalledWith({},'source','target',false);
  await expect(invoke({},'source','target')).resolves.toEqual({result:'existing'});
  await expect(invoke({},'source')).resolves.toEqual({result:'existing'});
  stopSecond();
  expect(() => invoke({},'source','target')).toThrow('Untrusted tab move');
  expect(ipcMain.removeHandler).not.toHaveBeenCalled();
  stopFirst();
  expect(ipcMain.removeHandler).toHaveBeenCalledWith('browser-transfer-tab-session');
});
