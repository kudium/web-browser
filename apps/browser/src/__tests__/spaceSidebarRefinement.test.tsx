import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { SpaceTitleButton } from '../components/UI/SpaceTitleButton';
import { SpaceHeading } from '../components/UI/SpaceHeading';
import { SidebarFolderLabel } from '../components/UI/SidebarFolderLabel';
import { favoriteMarkers } from '../utils/favoriteMarkers';
import { createTabLabelCache } from '../utils/smartTabLabels';

it('marks only favorites that draw the same icon, by initial or by number', () => {
  const marks = favoriteMarkers([
    { key: 'a', icon: 'ghost', name: 'Hocasa' },
    { key: 'b', icon: 'ghost', name: '“Studio”' },
    { key: 'c', icon: 'gpt', name: 'Plan' },
    { key: 'd', icon: 'gpt', name: 'Prices' },
    { key: 'e', icon: 'mail', name: 'Mail' },
    { key: 'f', name: 'Locked' },
    { key: 'g', name: 'Locked' },
  ]);
  expect([...marks]).toEqual([['a', 'H'], ['b', 'S'], ['c', '1'], ['d', '2']]);
});

it('reuses tab labels until the group changes and bounds what it keeps', () => {
  const labels = createTabLabelCache(2);
  const tabs = [
    { id: '1', title: 'Temp Mail - Disposable', url: 'https://a.example' },
    { id: '2', title: 'Temp Mail - Free', url: 'https://b.example' },
  ];
  const first = labels('mail', tabs);
  expect(first.get('1')).toBe('Disposable');
  expect(labels('mail', tabs.map((tab) => ({ ...tab })))).toBe(first);
  expect(labels('mail', [{ ...tabs[0], title: 'Temp Mail - Inbox' }, tabs[1]]).get('1')).toBe('Inbox');
  const kept = labels('mail', tabs);
  labels('b', tabs);
  labels('c', tabs);
  expect(labels('mail', tabs)).not.toBe(kept);
});

it('names the space, opens its menu and keeps search last after the drag area', () => {
  const open = jest.fn();
  const { container } = render(
    <SpaceHeading search={<button type="button">Search</button>}>
      <SpaceTitleButton name="Personal" focusLabel="Work" onOpen={open} />
    </SpaceHeading>,
  );
  const title = screen.getByRole('button', { name: 'Space menu for Personal' });
  expect(title).toHaveTextContent('Focus · Work');
  fireEvent.click(title);
  expect(open).toHaveBeenCalledTimes(1);
  const parts = [...container.querySelector('.space-heading')!.children];
  expect(parts[1]).toHaveClass('space-heading-drag-handle');
  expect(parts[2]).toHaveTextContent('Search');
});

it('quiets the chevron only where the icon already shows open or closed', () => {
  const { container, rerender } = render(<SidebarFolderLabel title="Mail" expanded quiet />);
  expect(container.querySelector('svg')).toHaveAttribute('data-quiet');
  rerender(<SidebarFolderLabel title="KudiTrust" expanded />);
  expect(container.querySelector('svg')).not.toHaveAttribute('data-quiet');
});
