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

test('keeps targets stable during pointer and keyboard interaction, then applies the latest order', () => {
  let latest = [...tabs];
  let revision = 0;
  let notify = () => {};
  const source = {
    read: () => latest,
    getSnapshot: () => revision,
    subscribe: (listener: () => void) => {
      notify = listener;
      return () => {};
    },
    onSelect: jest.fn((id: string) => {
      latest = [
        latest.find((tab) => tab.id === id)!,
        ...latest.filter((tab) => tab.id !== id),
      ];
      revision++;
      notify();
    }),
  };
  const view = render(<RecentTabsPanel active source={source} />);
  const panel = view.container.querySelector('.recent-tabs-panel')!;
  const order = () =>
    screen
      .getAllByRole('button')
      .map(
        (button) =>
          button.querySelector('.recent-tabs-copy > span')?.textContent,
      );
  const two = screen.getByRole('button', { name: /Tab two/ });
  fireEvent.mouseEnter(panel);
  fireEvent.click(two);
  expect(order()).toEqual(['Tab one', 'Tab two', 'Tab three']);
  fireEvent.click(screen.getByRole('button', { name: /Tab three/ }));
  expect(order()).toEqual(['Tab one', 'Tab two', 'Tab three']);
  fireEvent.focus(two);
  fireEvent.mouseLeave(panel);
  expect(order()).toEqual(['Tab one', 'Tab two', 'Tab three']);
  const one = screen.getByRole('button', { name: /Tab one/ });
  fireEvent.blur(two, { relatedTarget: one });
  fireEvent.focus(one);
  expect(order()).toEqual(['Tab one', 'Tab two', 'Tab three']);
  fireEvent.blur(one, { relatedTarget: document.body });
  expect(order()).toEqual(['Tab three', 'Tab two', 'Tab one']);
  expect(source.onSelect).toHaveBeenCalledTimes(2);
});

test('pending order does not survive a scope change or reopening, and unavailable tabs leave immediately', () => {
  let latest = [...tabs];
  const source = {
    read: () => latest,
    getSnapshot: () => 0,
    subscribe: () => () => {},
    onSelect: jest.fn(),
  };
  const view = render(<RecentTabsPanel active source={source} />);
  fireEvent.mouseEnter(view.container.querySelector('.recent-tabs-panel')!);
  latest = [tabs[2], tabs[0]];
  view.rerender(<RecentTabsPanel active source={source} />);
  const order = () =>
    screen
      .getAllByRole('button')
      .map(
        (button) =>
          button.querySelector('.recent-tabs-copy > span')?.textContent,
      );
  expect(order()).toEqual(['Tab one', 'Tab three']);
  view.rerender(<RecentTabsPanel active source={source} groupId="other" />);
  expect(order()).toEqual(['Tab three', 'Tab one']);
  latest = [tabs[0], tabs[2]];
  view.rerender(
    <RecentTabsPanel active={false} source={source} groupId="other" />,
  );
  view.rerender(<RecentTabsPanel active source={source} groupId="other" />);
  expect(order()).toEqual(['Tab one', 'Tab three']);
});

test('moving keyboard focus to a browser view preserves order while the pointer remains in the panel', () => {
  let latest = [...tabs];
  const source = {
    read: () => latest,
    getSnapshot: () => 0,
    subscribe: () => () => {},
    onSelect: jest.fn(),
  };
  const view = render(<RecentTabsPanel active source={source} />);
  const panel = view.container.querySelector('.recent-tabs-panel')!;
  fireEvent.mouseEnter(panel);
  fireEvent.focus(screen.getByRole('button', { name: /Tab two/ }));
  latest = [...tabs].reverse();
  view.rerender(<RecentTabsPanel active source={source} />);
  fireEvent(window, new Event('blur'));
  expect(screen.getAllByRole('button')[0]).toHaveTextContent('Tab one');
  fireEvent.mouseLeave(panel);
  expect(screen.getAllByRole('button')[0]).toHaveTextContent('Tab three');
});

test('a mouse press freezes targets even when the panel appeared beneath a stationary pointer', () => {
  let latest = [...tabs];
  const source = {
    read: () => latest,
    getSnapshot: () => 0,
    subscribe: () => () => {},
    onSelect: jest.fn(),
  };
  const view = render(<RecentTabsPanel active source={source} />);
  const panel = view.container.querySelector('.recent-tabs-panel')!;
  const press = new Event('pointerdown', { bubbles: true });
  Object.defineProperty(press, 'pointerType', { value: 'mouse' });
  fireEvent(screen.getByRole('button', { name: /Tab two/ }), press);
  latest = [...tabs].reverse();
  view.rerender(<RecentTabsPanel active source={source} />);
  expect(screen.getAllByRole('button')[0]).toHaveTextContent('Tab one');
  fireEvent.mouseLeave(panel);
  expect(screen.getAllByRole('button')[0]).toHaveTextContent('Tab three');
});

test('new visits wait until the pointer leaves, then appear in the latest order', () => {
  let latest = [...tabs];
  const source = {
    read: () => latest,
    getSnapshot: () => 0,
    subscribe: () => () => {},
    onSelect: jest.fn(),
  };
  const view = render(<RecentTabsPanel active source={source} />);
  const panel = view.container.querySelector('.recent-tabs-panel')!;
  fireEvent.mouseEnter(panel);
  latest = [{ ...tabs[0], id: 'four', name: 'Tab four' }, ...tabs];
  view.rerender(<RecentTabsPanel active source={source} />);
  expect(screen.queryByRole('button', { name: /Tab four/ })).toBeNull();
  fireEvent.mouseLeave(panel);
  expect(screen.getAllByRole('button')[0]).toHaveTextContent('Tab four');
});
