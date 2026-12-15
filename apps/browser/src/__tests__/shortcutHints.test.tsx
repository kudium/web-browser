import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  cleanup,
} from '@testing-library/react';
import { Code2, Bell } from 'lucide-react';
import { Profiler } from 'react';
import { ChromeIconButton } from '../components/UI/ChromeIconButton';
import { defaultShortcuts } from '../browser/shortcuts';
import { defaultPreferences } from '../browser/preferences';
import {
  registerShortcutHint,
  resetShortcutHints,
} from '../utils/shortcutHints';
import { triggerShortcutControl } from '../browser/featureShortcuts';
import { AssistantPanelDocumentContext } from '../components/UI/AssistantPanelContext';

let preferences: (value: typeof defaultPreferences) => void;
let native: (action: string) => void;
let resolvePreferences: (value: typeof defaultPreferences) => void;
let bridge: any;
beforeEach(() => {
  jest.useFakeTimers();
  bridge = {
    onPreferences: jest.fn((callback) => {
      preferences = callback;
      return jest.fn();
    }),
    preferences: jest.fn(
      () =>
        new Promise((resolve) => {
          resolvePreferences = resolve;
        }),
    ),
    onShortcut: jest.fn((callback) => {
      native = callback;
      return jest.fn();
    }),
    tooltip: jest.fn().mockResolvedValue(undefined),
  };
  (window as any).electron = { platform: 'darwin', browser: bridge };
});
afterEach(() => {
  cleanup();
  jest.useRealTimers();
  delete (window as any).electron;
});
function bounds(button: HTMLElement, left = 10) {
  return jest.spyOn(button, 'getBoundingClientRect').mockReturnValue({
    x: left,
    y: 10,
    left,
    top: 10,
    right: left + 28,
    bottom: 38,
    width: 28,
    height: 28,
    toJSON: () => {},
  });
}

it('shares listeners, waits 300ms, never rerenders controls for hold state, and resets', () => {
  const listener = jest.spyOn(document, 'addEventListener');
  const commits = jest.fn();
  const { unmount } = render(
    <Profiler id="controls" onRender={commits}>
      <ChromeIconButton
        label="Developer"
        icon={Code2}
        shortcutAction="developer-sidebar"
      />
      <ChromeIconButton
        label="Activity"
        icon={Bell}
        shortcutAction="activity-sidebar"
      />
    </Profiler>,
  );
  const initialCommits = commits.mock.calls.length;
  const measure = bounds(screen.getByLabelText('Developer'));
  bounds(screen.getByLabelText('Activity'), 40);
  expect(bridge.preferences).toHaveBeenCalledTimes(1);
  expect(bridge.onShortcut).toHaveBeenCalledTimes(1);
  expect(
    listener.mock.calls.filter(
      ([name, callback]) =>
        name === 'keydown' &&
        typeof callback === 'function' &&
        callback.name === 'keydown',
    ),
  ).toHaveLength(1);
  const button = screen.getByLabelText('Developer');
  expect(button).toHaveAttribute('aria-keyshortcuts', 'Meta+Alt+D');
  fireEvent.keyDown(document, { key: 'Meta', code: 'MetaLeft', metaKey: true });
  act(() => {
    jest.advanceTimersByTime(299);
  });
  expect(document.documentElement.dataset.shortcutHints).toBeUndefined();
  expect(measure).not.toHaveBeenCalled();
  act(() => {
    jest.advanceTimersByTime(1);
  });
  expect(document.documentElement.dataset.shortcutHints).toBe('true');
  expect(document.querySelector('.shortcut-hint-badge')).toHaveTextContent(
    '⌥D',
  );
  expect(screen.getByLabelText('Developer')).toBe(button);
  expect(commits).toHaveBeenCalledTimes(initialCommits);
  fireEvent.keyDown(document, { key: 'Meta', metaKey: true, repeat: true });
  act(() => {
    jest.advanceTimersByTime(600);
  });
  expect(measure).toHaveBeenCalledTimes(1);
  fireEvent.keyUp(document, { key: 'Meta', metaKey: false });
  expect(document.documentElement.dataset.shortcutHints).toBeUndefined();
  act(() => {
    native('shortcut-hints-start');
    jest.advanceTimersByTime(300);
  });
  expect(document.documentElement.dataset.shortcutHints).toBe('true');
  fireEvent.blur(window);
  expect(document.documentElement.dataset.shortcutHints).toBeUndefined();
  unmount();
  expect(document.querySelector('.shortcut-hints-layer')).toBeNull();
  listener.mockRestore();
});

it('uses live customization, ignores stale initial preferences, and omits unbound hints', () => {
  render(
    <ChromeIconButton
      label="Developer"
      icon={Code2}
      shortcutAction="developer-sidebar"
    />,
  );
  act(() =>
    preferences({
      ...defaultPreferences,
      shortcuts: {
        ...defaultShortcuts,
        'developer-sidebar': ['Mod+Shift+KeyD'],
      },
    }),
  );
  expect(screen.getByLabelText('Developer')).toHaveAttribute(
    'aria-keyshortcuts',
    'Meta+Shift+D',
  );
  act(() => resolvePreferences(defaultPreferences));
  expect(screen.getByLabelText('Developer')).toHaveAttribute(
    'aria-keyshortcuts',
    'Meta+Shift+D',
  );
  act(() =>
    preferences({
      ...defaultPreferences,
      shortcuts: { ...defaultShortcuts, 'developer-sidebar': [] },
    }),
  );
  expect(screen.getByLabelText('Developer')).not.toHaveAttribute(
    'aria-keyshortcuts',
  );
  expect(document.querySelector('.shortcut-hint-badge')).toBeNull();
});

it('cancels a short tap, focus changes and pending work, and leaves disabled actions inert', () => {
  const onClick = jest.fn();
  const { unmount } = render(
    <ChromeIconButton
      label="Developer"
      icon={Code2}
      shortcutAction="developer-sidebar"
      disabled
      onClick={onClick}
    />,
  );
  bounds(screen.getByLabelText('Developer'));
  fireEvent.keyDown(document, { key: 'Meta', metaKey: true });
  fireEvent.keyUp(document, { key: 'Meta', metaKey: false });
  act(() => {
    jest.advanceTimersByTime(500);
  });
  expect(document.documentElement.dataset.shortcutHints).toBeUndefined();
  act(() => {
    native('shortcut-hints-start');
    jest.advanceTimersByTime(300);
  });
  expect(document.querySelector('.shortcut-hint-badge')).toHaveAttribute(
    'data-disabled',
    'true',
  );
  expect(triggerShortcutControl(document, 'developer-sidebar')).toBe(false);
  expect(onClick).not.toHaveBeenCalled();
  resetShortcutHints(document);
  fireEvent.keyDown(document, { key: 'Meta', metaKey: true });
  fireEvent.focusIn(screen.getByLabelText('Developer'));
  act(() => {
    jest.advanceTimersByTime(500);
  });
  expect(document.documentElement.dataset.shortcutHints).toBeUndefined();
  fireEvent.keyDown(document, { key: 'Meta', metaKey: true });
  unmount();
  act(() => {
    jest.advanceTimersByTime(500);
  });
  expect(document.documentElement.dataset.shortcutHints).toBeUndefined();
});

it('owns an independent overlay and cleanup in floating documents', () => {
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  const button = doc.createElement('button');
  const anchor = doc.createElement('span');
  button.appendChild(anchor);
  doc.body.appendChild(button);
  bounds(button);
  const stop = registerShortcutHint(anchor, '⌘⌥N');
  fireEvent.keyDown(doc, { key: 'Meta', metaKey: true });
  act(() => {
    jest.advanceTimersByTime(300);
  });
  expect(doc.documentElement.dataset.shortcutHints).toBe('true');
  expect(document.documentElement.dataset.shortcutHints).toBeUndefined();
  fireEvent.keyDown(doc, { key: 'Escape', metaKey: true });
  expect(doc.documentElement.dataset.shortcutHints).toBeUndefined();
  stop();
  frame.remove();
});

it('refreshes an action that becomes pending while badges are already revealed', async () => {
  const { rerender } = render(
    <ChromeIconButton
      label="Developer"
      icon={Code2}
      shortcutAction="developer-sidebar"
    />,
  );
  bounds(screen.getByLabelText('Developer'));
  act(() => {
    native('shortcut-hints-start');
    jest.advanceTimersByTime(300);
  });
  expect(document.querySelector('.shortcut-hint-badge')).toHaveAttribute(
    'data-disabled',
    'false',
  );
  rerender(
    <ChromeIconButton
      label="Developer"
      icon={Code2}
      shortcutAction="developer-sidebar"
      disabled
    />,
  );
  await act(async () => {
    await Promise.resolve();
  });
  act(() => {
    jest.advanceTimersByTime(20);
  });
  expect(document.querySelector('.shortcut-hint-badge')).toHaveAttribute(
    'data-disabled',
    'true',
  );
});

it('moves a retained control into a floating document without remounting its hint', () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  const floating = frame.contentDocument!;
  const view = (doc: Document) => (
    <AssistantPanelDocumentContext.Provider value={doc}>
      <ChromeIconButton
        label="Developer"
        icon={Code2}
        shortcutAction="developer-sidebar"
      />
    </AssistantPanelDocumentContext.Provider>
  );
  const { rerender, unmount } = render(view(document), { container });
  const original = container.querySelector('.shortcut-hint-anchor');
  floating.body.appendChild(container);
  rerender(view(floating));
  expect(container.querySelector('.shortcut-hint-anchor')).toBe(original);
  bounds(container.querySelector('button')!);
  fireEvent.keyDown(floating, { key: 'Meta', metaKey: true });
  act(() => {
    jest.advanceTimersByTime(300);
  });
  expect(floating.documentElement.dataset.shortcutHints).toBe('true');
  expect(document.documentElement.dataset.shortcutHints).toBeUndefined();
  unmount();
  container.remove();
  frame.remove();
});

it('preserves default and customized bindings when an isolated host returns partial preferences', async () => {
  render(
    <ChromeIconButton
      label="Developer"
      icon={Code2}
      shortcutAction="developer-sidebar"
    />,
  );
  const button = screen.getByLabelText('Developer');
  await act(async () => {
    resolvePreferences({} as typeof defaultPreferences);
  });
  expect(button).toHaveAttribute('aria-keyshortcuts', 'Meta+Alt+D');
  act(() =>
    preferences({
      ...defaultPreferences,
      shortcuts: { ...defaultShortcuts, 'developer-sidebar': ['Meta+Shift+D'] },
    }),
  );
  expect(button).toHaveAttribute('aria-keyshortcuts', 'Meta+Shift+D');
  act(() => preferences({ activitySound: false } as typeof defaultPreferences));
  expect(button).toHaveAttribute('aria-keyshortcuts', 'Meta+Shift+D');
});
