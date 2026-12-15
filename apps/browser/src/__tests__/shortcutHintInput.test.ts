import { EventEmitter } from 'events';
import { registerShortcutHintInput } from '../main/shortcutHintInput';

it('observes native page modifiers once without preventing input, and cleans up', () => {
  const contents = new EventEmitter();
  const host = new EventEmitter();
  const send = jest.fn();
  const event = { preventDefault: jest.fn() };
  const stop = registerShortcutHintInput(
    contents as any,
    send,
    true,
    host as any,
  );
  const input = (value: object) =>
    contents.emit('before-input-event', event, value);
  input({ type: 'keyDown', key: 'Meta', code: 'MetaLeft', meta: true });
  input({
    type: 'keyDown',
    key: 'Meta',
    code: 'MetaLeft',
    meta: true,
    isAutoRepeat: true,
  });
  input({ type: 'keyDown', key: 'd', code: 'KeyD', meta: true, alt: true });
  expect(send.mock.calls).toEqual([['shortcut-hints-start']]);
  input({ type: 'keyUp', key: 'Meta', code: 'MetaLeft', meta: false });
  expect(send.mock.calls.at(-1)).toEqual(['shortcut-hints-end']);
  input({ type: 'keyDown', key: 'Meta', code: 'MetaRight', meta: true });
  host.emit('blur');
  input({ type: 'keyDown', key: 'Meta', code: 'MetaLeft', meta: true });
  input({ type: 'keyDown', key: 'a', meta: false }); // Recover even if key-up was lost.
  expect(send.mock.calls.slice(-3)).toEqual([
    ['shortcut-hints-end'],
    ['shortcut-hints-start'],
    ['shortcut-hints-end'],
  ]);
  expect(event.preventDefault).not.toHaveBeenCalled();
  stop();
  expect(contents.listenerCount('before-input-event')).toBe(0);
  expect(host.listenerCount('blur')).toBe(0);
});

it('uses Control on other platforms and resets on Escape and disposal', () => {
  const contents = new EventEmitter();
  const send = jest.fn();
  const stop = registerShortcutHintInput(contents as any, send, false);
  const input = (value: object) =>
    contents.emit('before-input-event', {}, value);
  input({ type: 'keyDown', key: 'Meta', meta: true });
  expect(send).not.toHaveBeenCalled();
  input({
    type: 'keyDown',
    key: 'Control',
    code: 'ControlLeft',
    control: true,
  });
  input({ type: 'keyDown', key: 'Escape', control: true });
  expect(send.mock.calls).toEqual([
    ['shortcut-hints-start'],
    ['shortcut-hints-end'],
  ]);
  input({
    type: 'keyDown',
    key: 'Control',
    code: 'ControlRight',
    control: true,
  });
  stop();
  expect(send.mock.calls.at(-1)).toEqual(['shortcut-hints-end']);
});
