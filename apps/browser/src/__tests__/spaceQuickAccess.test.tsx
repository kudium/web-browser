import '@testing-library/jest-dom';
import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SpaceQuickAccess } from '../components/UI/SpaceQuickAccess';
import type { IApp } from '../types';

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

const tabs = Array.from({ length: 12 }, (_, index) => ({
  id: `tab-${index}`,
  name: `Page ${index}`,
  sessionName: 'Research',
  url: `https://example.com/${index}`,
  icon: 'https://example.com/favicon.png',
})) as IApp[];
function Fixture({
  getRecentTabs,
  create,
  select,
}: {
  getRecentTabs: () => IApp[];
  create: (action: string) => void;
  select: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Theme>
      <SpaceQuickAccess
        open={open}
        onOpenChange={setOpen}
        boundary={null}
        getRecentTabs={getRecentTabs}
        selectedId="tab-0"
        onCreate={create}
        onSelectTab={select}
      />
    </Theme>
  );
}
function openMenu() {
  fireEvent.keyDown(screen.getByRole('button', { name: 'Quick access' }), {
    key: 'Enter',
  });
}

test('opens lazily with ten recent tabs and no remote favicon work; cancelling performs no action', async () => {
  const recent = jest.fn(() => tabs),
    create = jest.fn(),
    select = jest.fn();
  const images = jest.spyOn(window, 'Image');
  try {
    render(<Fixture getRecentTabs={recent} create={create} select={select} />);
    expect(recent).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
    openMenu();
    expect(
      screen.getByRole('menu', { name: 'Quick access' }),
    ).toBeInTheDocument();
    expect(
      screen
        .getAllByRole('menuitem')
        .filter((item) => item.classList.contains('space-quick-access-tab')),
    ).toHaveLength(10);
    expect(screen.queryByText('Page 10')).toBeNull();
    expect(
      screen.getByRole('menuitem', { name: 'Page 0 Research' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(images).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(create).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
  } finally {
    images.mockRestore();
  }
});

test('dispatches creation and existing-tab selection and refreshes recent tabs on reopening', async () => {
  const recent = jest.fn(() => tabs),
    create = jest.fn(),
    select = jest.fn();
  render(<Fixture getRecentTabs={recent} create={create} select={select} />);
  openMenu();
  fireEvent.click(screen.getByRole('menuitem', { name: 'New Note' }));
  expect(create).toHaveBeenCalledWith('new-note');
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  recent.mockReturnValue([tabs[2]]);
  openMenu();
  expect(screen.queryByText('Page 0')).toBeNull();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Page 2 Research' }));
  expect(select).toHaveBeenCalledWith('tab-2');
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  recent.mockReturnValue([]);
  fireEvent.contextMenu(screen.getByRole('button', { name: 'Quick access' }));
  expect(screen.getByText('No recent tabs')).toBeInTheDocument();
  expect(
    screen.getByRole('menuitem', { name: 'New Tab…' }),
  ).toBeInTheDocument();
});
