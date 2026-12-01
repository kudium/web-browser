import '@testing-library/jest-dom';
import { Theme } from '@radix-ui/themes';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Tooltip } from '../components/UI/Tooltip';
const originalResizeObserver = global.ResizeObserver;
beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver;
});
afterAll(() => {
  global.ResizeObserver = originalResizeObserver;
});

import {
  subscribeTooltipLifecycle,
  tooltipInteractionAllowed,
} from '../utils/tooltipLifecycle';

it('shares lifecycle listeners and requires fresh interaction after restored focus', () => {
  const first = jest.fn(),
    second = jest.fn();
  const stopFirst = subscribeTooltipLifecycle(document, first);
  const stopSecond = subscribeTooltipLifecycle(document, second);
  window.dispatchEvent(new Event('blur'));
  window.dispatchEvent(new Event('focus'));
  expect(first).toHaveBeenCalledTimes(2);
  expect(second).toHaveBeenCalledTimes(2);
  expect(tooltipInteractionAllowed(document)).toBe(false);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
  expect(tooltipInteractionAllowed(document)).toBe(true);
  stopFirst();
  stopSecond();
  window.dispatchEvent(new Event('blur'));
  expect(first).toHaveBeenCalledTimes(2);
});

it('closes a Radix hint on app blur, retains its trigger and rejects restored focus', async () => {
  render(
    <Theme>
      <Tooltip content="Helpful hint">
        <button>Trigger</button>
      </Tooltip>
    </Theme>,
  );
  const trigger = screen.getByRole('button', { name: 'Trigger' });
  fireEvent.focus(trigger);
  expect(await screen.findByRole('tooltip')).toBeInTheDocument();
  act(() => window.dispatchEvent(new Event('blur')));
  expect(screen.queryByRole('tooltip')).toBeNull();
  act(() => window.dispatchEvent(new Event('focus')));
  fireEvent.focus(trigger);
  expect(screen.queryByRole('tooltip')).toBeNull();
  expect(screen.getByRole('button')).toBe(trigger);
  fireEvent.keyDown(document, { key: 'Tab' });
  fireEvent.focus(trigger);
  expect(await screen.findByRole('tooltip')).toBeInTheDocument();
});
