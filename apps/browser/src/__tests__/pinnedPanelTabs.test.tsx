import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import {
  PinnedPanelTabs,
  usePanelPins,
  PANEL_PINS_KEY,
  readPanelPins,
} from '../components/UI/PinnedPanelTabs';
import { browser } from '../browser/client';

jest.mock('../browser/client', () => ({
  browser: { nativeMenu: jest.fn().mockResolvedValue(null) },
}));
const choices = [
  { id: 'one', key: 'stable-one', title: 'One' },
  { id: 'two', key: 'stable-two', title: 'Two' },
];
function Fixture({ available = choices }: { available?: typeof choices }) {
  const pins = usePanelPins(),
    [selected, setSelected] = useState('one');
  return (
    <>
      <button onClick={() => pins.toggle('stable-one')}>Toggle one</button>
      <button onClick={() => pins.toggle('stable-two')}>Toggle two</button>
      <PinnedPanelTabs
        choices={available}
        selected={selected}
        pins={pins}
        onSelect={setSelected}
      />
    </>
  );
}
beforeEach(() => {
  localStorage.clear();
  HTMLElement.prototype.scrollIntoView = jest.fn();
  (browser.nativeMenu as jest.Mock).mockClear();
});
test('ignores malformed preferences and deduplicates stable keys', () => {
  localStorage.setItem(PANEL_PINS_KEY, 'bad');
  expect(readPanelPins()).toEqual([]);
  localStorage.setItem(PANEL_PINS_KEY, '["stable-one",7,"stable-one",""]');
  expect(readPanelPins()).toEqual(['stable-one']);
});
test('retained hosts share mutations and preserve unavailable pins', () => {
  localStorage.setItem(PANEL_PINS_KEY, '["unavailable"]');
  const view = render(
    <>
      <Fixture />
      <Fixture available={[]} />
    </>,
  );
  fireEvent.click(screen.getAllByText('Toggle one')[0]);
  fireEvent.click(screen.getAllByText('Toggle two')[1]);
  expect(readPanelPins()).toEqual(['stable-two', 'stable-one', 'unavailable']);
  expect(screen.getByRole('button', { name: 'Two' })).toBeVisible();
  view.rerender(
    <>
      <Fixture available={[]} />
      <Fixture />
    </>,
  );
  expect(screen.getByRole('button', { name: 'One' })).toBeVisible();
});
test('keyboard wraps, Home/End select and focus, menus build only on request', async () => {
  localStorage.setItem(PANEL_PINS_KEY, '["stable-one","stable-two"]');
  render(<Fixture />);
  const one = screen.getByRole('button', { name: 'One' }),
    two = screen.getByRole('button', { name: 'Two' });
  fireEvent.keyDown(one, { key: 'ArrowLeft' });
  expect(two).toHaveFocus();
  expect(two).toHaveAttribute('aria-current', 'page');
  fireEvent.keyDown(two, { key: 'Home' });
  expect(one).toHaveFocus();
  fireEvent.keyDown(one, { key: 'End' });
  expect(two).toHaveFocus();
  expect(browser.nativeMenu).not.toHaveBeenCalled();
  (browser.nativeMenu as jest.Mock).mockResolvedValueOnce('1');
  await act(async () => {
    fireEvent.keyDown(two, { key: 'F10', shiftKey: true });
  });
  expect(readPanelPins()).toEqual(['stable-two', 'stable-one']);
  (browser.nativeMenu as jest.Mock).mockResolvedValueOnce('0');
  await act(async () => {
    fireEvent.contextMenu(two);
  });
  expect(readPanelPins()).toEqual(['stable-one']);
});

test('new pins appear first and unpinning keeps the active page and keyboard focus', () => {
  render(<Fixture />);
  fireEvent.click(screen.getByText('Toggle one'));
  fireEvent.click(screen.getByText('Toggle two'));
  const navigation = screen.getByRole('navigation', { name: 'Pinned panels' });
  expect(
    [...navigation.querySelectorAll('[data-panel-id]')].map(
      (button) => button.textContent,
    ),
  ).toEqual(['Two', 'One']);
  const close = screen.getByRole('button', { name: 'Unpin Two' });
  close.focus();
  fireEvent.click(close);
  expect(readPanelPins()).toEqual(['stable-one']);
  expect(screen.getByRole('button', { name: 'One' })).toHaveFocus();
  expect(screen.getByRole('button', { name: 'One' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Unpin One' }));
  expect(
    screen.queryByRole('navigation', { name: 'Pinned panels' }),
  ).not.toBeInTheDocument();
});
