/** @jest-environment node */
import { EventEmitter } from 'events';
import { registerTabNavigationKeys } from '../main/tabNavigationKeys';
import { defaultShortcuts } from '../browser/shortcuts';

jest.mock('../main/preferences', () => ({ getBrowserPreferences: () => ({ shortcuts: mockShortcuts }) }));
jest.mock('../main/tabShortcutCapture', () => ({ captureTabShortcuts: jest.fn(() => jest.fn()) }));
const mockShortcuts = defaultShortcuts;
test('panel focus drives the held switcher and leaves other keys alone', () => {
  const send = jest.fn();
  const contents = Object.assign(new EventEmitter(), { setIgnoreMenuShortcuts: jest.fn(), isDestroyed: () => false });
  registerTabNavigationKeys(contents as any, () => ({ isDestroyed: () => false, webContents: { send } }) as any);
  const event = { preventDefault: jest.fn() };
  const key = (type: string, code: string, extra = {}) => contents.emit('before-input-event', event, { type, code, key: code.replace('Left', ''), control: true, shift: false, alt: false, meta: false, ...extra });
  key('keyUp', 'ControlLeft', { control: false }); key('keyDown', 'KeyA'); key('keyDown', 'Escape', { control: false });
  expect(send).not.toHaveBeenCalled();
  key('keyDown', 'Tab'); key('keyDown', 'Tab', { shift: true }); key('keyUp', 'ControlLeft', { control: false });
  key('keyDown', 'Tab'); key('keyDown', 'Escape'); key('keyUp', 'ControlLeft', { control: false });
  expect(send.mock.calls.map(call => call[1])).toEqual(['tab-switcher-next', 'tab-switcher-previous', 'tab-switcher-commit', 'tab-switcher-next', 'tab-switcher-cancel']);
  expect(event.preventDefault).not.toHaveBeenCalled();
});
