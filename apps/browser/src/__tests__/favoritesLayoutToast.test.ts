/** @jest-environment node */
import { BrowserWindow, ipcMain } from 'electron';
import { dismissAppToast, showAppToast } from '../main/appToast';
import { updateBrowserPreferences } from '../main/preferences';
import { registerFavoritesLayoutToast } from '../main/favoritesLayoutToast';

let mockLayout = 'auto';
let mockChanged: () => void;
jest.mock('electron', () => ({ ipcMain: { handle: jest.fn() }, BrowserWindow: { fromWebContents: jest.fn() } }));
jest.mock('../main/appToast', () => ({ showAppToast: jest.fn(async () => {}), dismissAppToast: jest.fn() }));
jest.mock('../main/preferences', () => ({
  getBrowserPreferences: () => ({ favoritesLayout: mockLayout }),
  updateBrowserPreferences: jest.fn(),
  onBrowserPreferencesChanged: (listener: () => void) => { mockChanged = listener; },
}));
const sender = { mainFrame: {} } as any;
const event = { sender, senderFrame: sender.mainFrame };
const owner = { isDestroyed: () => false };
let call: (event: unknown, shown: unknown) => Promise<void>;
beforeEach(() => {
  jest.clearAllMocks(); mockLayout = 'auto';
  (BrowserWindow.fromWebContents as jest.Mock).mockReturnValue(owner);
  registerFavoritesLayoutToast(contents => contents === sender);
  [[, call]] = (ipcMain.handle as jest.Mock).mock.calls;
});
const toast = () => (showAppToast as jest.Mock).mock.calls[0][1];

test.each([['list', 'icons'], ['icons', 'list']])('a switch to %s can be undone to %s', async (shown, previous) => {
  await call(event, shown);
  expect(showAppToast).toHaveBeenCalledWith(owner, expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }));
  toast().action.run();
  expect(updateBrowserPreferences).toHaveBeenCalledWith({ favoritesLayout: previous });
});
test('a newer choice closes the toast and is never overwritten', async () => {
  await call(event, 'list');
  mockLayout = 'list'; mockChanged();
  expect(dismissAppToast).toHaveBeenCalledWith('favorites-layout');
  toast().action.run();
  expect(updateBrowserPreferences).not.toHaveBeenCalled();
  (showAppToast as jest.Mock).mockClear();
  await call(event, 'icons');
  expect(showAppToast).not.toHaveBeenCalled();
});
test('rejects untrusted and invalid requests', async () => {
  await expect(call({ sender, senderFrame: {} }, 'list')).rejects.toThrow('Untrusted');
  await expect(call(event, 'grid')).rejects.toThrow('Invalid');
  expect(showAppToast).not.toHaveBeenCalled();
});
