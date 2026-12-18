import { terminalShortcut } from '../browser/terminalKeys';

const key = (value: string, modifiers: Partial<KeyboardEvent> = {}) =>
  terminalShortcut({ key: value, metaKey: false, altKey: false, ctrlKey: false, shiftKey: false, ...modifiers });

it('maps macOS line and word navigation to shell editing sequences', () => {
  expect(key('ArrowLeft', { metaKey: true })).toEqual({ input: '\x01' });
  expect(key('ArrowRight', { metaKey: true })).toEqual({ input: '\x05' });
  expect(key('Backspace', { metaKey: true })).toEqual({ input: '\x15' });
  expect(key('Delete', { metaKey: true })).toEqual({ input: '\x0b' });
  expect(key('ArrowLeft', { altKey: true })).toEqual({ input: '\x1bb' });
  expect(key('ArrowRight', { altKey: true })).toEqual({ input: '\x1bf' });
  expect(key('Delete', { altKey: true })).toEqual({ input: '\x1bd' });
  expect(key('ArrowUp', { metaKey: true })).toEqual({ scroll: 'top' });
  expect(key('End', { metaKey: true })).toEqual({ scroll: 'bottom' });
});

it('leaves plain keys, other shortcuts and selection modifiers to the terminal', () => {
  expect(key('ArrowLeft')).toBeUndefined();
  expect(key('Backspace', { altKey: true })).toBeUndefined();
  expect(key('ArrowLeft', { metaKey: true, altKey: true })).toBeUndefined();
  expect(key('ArrowLeft', { metaKey: true, shiftKey: true })).toBeUndefined();
  expect(key('ArrowLeft', { ctrlKey: true })).toBeUndefined();
  expect(key('c', { metaKey: true })).toBeUndefined();
});
