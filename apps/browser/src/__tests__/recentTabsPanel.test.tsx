import '@testing-library/jest-dom';
import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { RecentTabsPanel } from '../components/UI/RecentTabsPanel';
import { useTabSwitcher } from '../utils/hooks/useTabSwitcher';
import type { IApp } from '../types';
import { tabThumbnailIdentity } from '../browser/tabThumbnails';
import { loginProfileKey } from '../utils/groups';

const tabs = ['one', 'two', 'three'].map((id, index) => ({
  id,
  name: `Tab ${id}`,
  url: `https://${id}.example`,
  icon: '',
  sessionId: index === 2 ? 'other' : 'work',
  sessionName: 'Work',
})) as IApp[];

test('opens the shared tab menu only on right-click or a menu keyboard shortcut without selecting the tab', () => {
  const onSelect = jest.fn();
  const onContextMenu = jest.fn();
  const parentMenu = jest.fn();
  render(
    <div onContextMenu={parentMenu}>
      <RecentTabsPanel
        active
        source={{
          read: () => tabs,
          subscribe: () => () => {},
          getSnapshot: () => 0,
          onSelect,
          onContextMenu,
        }}
      />
    </div>,
  );
  expect(onContextMenu).not.toHaveBeenCalled();
  const row = screen.getByRole('button', { name: /Tab two/ });
  fireEvent.mouseEnter(row);
  expect(onContextMenu).not.toHaveBeenCalled();
  fireEvent.contextMenu(row.querySelector('.horizontal-tab-preview')!);
  expect(onContextMenu).toHaveBeenLastCalledWith('two');
  expect(parentMenu).not.toHaveBeenCalled();
  expect(onSelect).not.toHaveBeenCalled();
  fireEvent.keyDown(row, { key: 'ContextMenu' });
  fireEvent.keyDown(row, { key: 'F10', shiftKey: true });
  expect(onContextMenu).toHaveBeenCalledTimes(3);
  fireEvent.keyDown(row, { key: 'F10' });
  expect(onContextMenu).toHaveBeenCalledTimes(3);
  fireEvent.click(row);
  expect(onSelect).toHaveBeenCalledWith('two');
  expect(onContextMenu).toHaveBeenCalledTimes(3);
});

test('tracks real visits, moves clicked tabs to the front, filters groups and prunes removed tabs', () => {
  let visit: (id: string) => void;
  function Fixture({
    groupId,
    items = tabs,
  }: {
    groupId?: string;
    items?: IApp[];
  }) {
    const [selected, setSelected] = useState('one');
    visit = setSelected;
    const mru = useTabSwitcher(
      items,
      selected,
      (tab) => setSelected(tab.id),
      'work',
    );
    return (
      <RecentTabsPanel
        active
        groupId={groupId}
        source={{
          read: (group) =>
            mru.getRecentTabs(50, (tab) => !group || tab.sessionId === group),
          subscribe: mru.subscribeRecentTabs,
          getSnapshot: mru.getRecentRevision,
          selectedId: selected,
          onSelect: setSelected,
        }}
      />
    );
  }
  const view = render(<Fixture />);
  const order = () =>
    screen
      .getAllByRole('button')
      .map((button) => button.querySelector('.recent-tabs-copy')?.textContent);
  expect(order()).toEqual(['Tab oneWork']);
  act(() => visit('two'));
  act(() => visit('three'));
  expect(order()).toEqual(['Tab threeWork', 'Tab twoWork', 'Tab oneWork']);
  fireEvent.click(screen.getByRole('button', { name: /Tab one/ }));
  expect(order()).toEqual(['Tab oneWork', 'Tab threeWork', 'Tab twoWork']);
  expect(screen.getByRole('button', { name: /Tab one/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
  view.rerender(<Fixture groupId="work" />);
  expect(order()).toEqual(['Tab oneWork', 'Tab twoWork']);
  view.rerender(<Fixture groupId="work" items={[tabs[0], tabs[2]]} />);
  expect(order()).toEqual(['Tab oneWork']);
  view.rerender(<Fixture groupId="missing" />);
  expect(screen.getByText('No recent tabs')).toBeInTheDocument();
});

test('pauses subscriptions and list work while hidden, then catches up when reopened', () => {
  const read = jest.fn(() => tabs);
  const stop = jest.fn();
  const subscribe = jest.fn(() => stop);
  const source = { read, subscribe, getSnapshot: () => 0, onSelect: jest.fn() };
  const view = render(<RecentTabsPanel source={source} active={false} />);
  expect(read).not.toHaveBeenCalled();
  expect(subscribe).not.toHaveBeenCalled();
  view.rerender(<RecentTabsPanel source={source} active />);
  expect(screen.getAllByRole('button')).toHaveLength(3);
  expect(subscribe).toHaveBeenCalledTimes(1);
  view.rerender(<RecentTabsPanel source={source} active={false} />);
  expect(stop).toHaveBeenCalledTimes(1);
  read.mockClear();
  view.rerender(
    <RecentTabsPanel source={source} active={false} groupId="work" />,
  );
  expect(read).not.toHaveBeenCalled();
});

test('reuses cached previews and falls back safely after a website or profile change', () => {
  const image = 'data:image/png;base64,cached';
  const source = {
    read: () => [tabs[0]],
    subscribe: () => () => {},
    getSnapshot: () => 0,
    onSelect: jest.fn(),
    thumbnails: {
      one: {
        id: 'one',
        image,
        identity: tabThumbnailIdentity(loginProfileKey(tabs[0]), tabs[0].url),
      },
    },
  };
  const view = render(<RecentTabsPanel active source={source} />);
  const preview = () => view.container.querySelector('.horizontal-tab-preview');
  expect(preview()).toHaveAttribute('data-captured', 'true');
  expect(preview()?.querySelector('img')).toHaveAttribute('src', image);
  view.rerender(
    <RecentTabsPanel
      active
      source={{
        ...source,
        read: () => [{ ...tabs[0], url: 'https://different.example' }],
      }}
    />,
  );
  expect(preview()).not.toHaveAttribute('data-captured');
  expect(preview()?.querySelector('img')).toBeNull();
  view.rerender(
    <RecentTabsPanel
      active
      source={{
        ...source,
        read: () => [{ ...tabs[0], sessionProfileId: 'different-profile' }],
      }}
    />,
  );
  expect(preview()).not.toHaveAttribute('data-captured');
});
