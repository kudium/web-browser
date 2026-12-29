import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { SpaceDownloadsButton } from '../components/UI/SpaceDownloadsButton';
import type { DownloadRecord } from '../browser/downloads';

jest.mock('../browser/client', () => ({
  browser: {
    downloads: jest.fn().mockResolvedValue([]),
    downloadThumbnail: jest.fn().mockResolvedValue(null),
    downloadRecovery: jest
      .fn()
      .mockResolvedValue({ status: 'none', canReveal: false }),
    onDownloads: jest.fn(() => () => {}),
    onShortcut: jest.fn(() => () => {}),
  },
}));

const record = (values: Partial<DownloadRecord>): DownloadRecord => ({
  id: 'one',
  name: 'sample.zip',
  path: '/tmp/sample.zip',
  mime: 'application/zip',
  startedAt: 1,
  receivedBytes: 0,
  totalBytes: 100,
  state: 'progressing',
  active: true,
  paused: false,
  ...values,
});
it('hides without active or completed downloads and opens retained completed downloads', () => {
  const onOpen = jest.fn();
  const { rerender } = render(
    <Theme>
      <SpaceDownloadsButton records={[]} onOpen={onOpen} />
    </Theme>,
  );
  expect(screen.queryByRole('button')).toBeNull();
  rerender(
    <Theme>
      <SpaceDownloadsButton
        records={[record({ state: 'cancelled', active: false })]}
        onOpen={onOpen}
      />
    </Theme>,
  );
  expect(screen.queryByRole('button')).toBeNull();
  rerender(
    <Theme>
      <SpaceDownloadsButton
        records={[record({ state: 'completed', active: false })]}
        onOpen={onOpen}
      />
    </Theme>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Downloads' }));
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'View all downloads' })).toBeNull();
  expect(document.querySelector('.space-downloads-progress')).toBeNull();
});
it('keeps Recent downloads open after viewing clears the badge, then opens the full page on the next click', () => {
  const onOpen = jest.fn();
  const onViewed = jest.fn();
  const records = [record({ state: 'completed', active: false })];
  const button = (unseenCount: number) => (
    <Theme>
      <SpaceDownloadsButton
        records={records}
        unseenCount={unseenCount}
        onOpen={onOpen}
        onViewed={onViewed}
      />
    </Theme>
  );
  const { rerender } = render(button(1));
  fireEvent.click(screen.getByRole('button', { name: 'Downloads' }));
  expect(onViewed).toHaveBeenCalledTimes(1);
  expect(onOpen).not.toHaveBeenCalled();
  rerender(button(0));
  expect(screen.getByRole('button', { name: 'View all downloads' })).toBeVisible();
  expect(onOpen).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Downloads' }));
  expect(screen.queryByRole('button', { name: 'View all downloads' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Downloads' }));
  expect(onOpen).toHaveBeenCalledTimes(1);
});
it('opens the full page from View all downloads while the popup is open', () => {
  const onOpen = jest.fn();
  render(
    <Theme>
      <SpaceDownloadsButton
        records={[record({ state: 'completed', active: false })]}
        unseenCount={1}
        onOpen={onOpen}
      />
    </Theme>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Downloads' }));
  fireEvent.click(screen.getByRole('button', { name: 'View all downloads' }));
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'View all downloads' })).toBeNull();
});
it('weights progress by bytes and excludes completed downloads', () => {
  render(
    <Theme>
      <SpaceDownloadsButton
        records={[
          record({ receivedBytes: 50 }),
          record({ id: 'two', totalBytes: 300, receivedBytes: 150 }),
          record({
            id: 'done',
            state: 'completed',
            active: false,
            totalBytes: 1000,
            receivedBytes: 1000,
          }),
        ]}
        onOpen={() => {}}
      />
    </Theme>,
  );
  expect(
    screen.getByRole('button', { name: 'Downloads — 2 active, 50%' }),
  ).toBeInTheDocument();
  expect(
    document.querySelector('.space-downloads-progress circle:last-child'),
  ).toHaveAttribute('stroke-dasharray', '50 100');
});
it('uses an indeterminate arc for unknown sizes and stops motion when paused', () => {
  const { rerender } = render(
    <Theme>
      <SpaceDownloadsButton
        records={[record({ totalBytes: 0 })]}
        onOpen={() => {}}
      />
    </Theme>,
  );
  expect(document.querySelector('.space-downloads-progress')).toHaveAttribute(
    'data-indeterminate',
    'true',
  );
  rerender(
    <Theme>
      <SpaceDownloadsButton
        records={[record({ totalBytes: 0, paused: true })]}
        onOpen={() => {}}
      />
    </Theme>,
  );
  expect(
    document.querySelector('.space-downloads-progress'),
  ).not.toHaveAttribute('data-indeterminate');
  expect(
    screen.getByRole('button', { name: 'Downloads — 1 active, paused' }),
  ).toBeInTheDocument();
});

it('keeps interrupted and pending downloads accessible without spinning', () => {
  const button = (records: DownloadRecord[]) => (
    <Theme><SpaceDownloadsButton records={records} onOpen={() => {}} /></Theme>
  );
  const { rerender } = render(button([record({ totalBytes: 0 })]));
  for (const values of [
    { state: 'interrupted' as const, resumable: true },
    { awaitingSaveLocation: true },
    { stalled: true },
    { state: 'interrupted' as const, active: false, resuming: true },
    { state: 'interrupted' as const, active: false, resumable: true },
    { active: false, state: 'completed' as const },
    { active: false, state: 'cancelled' as const },
  ]) {
    rerender(button([record(values)]));
    expect(document.querySelector('.space-downloads-progress')).toBeNull();
    if (values.active !== false || values.state === 'interrupted') expect(screen.getByRole('button', {name:'Downloads'})).toBeVisible();
  }
  rerender(button([record({receivedBytes: 40}), record({id:'paused', paused:true, totalBytes:0})]));
  expect(screen.getByRole('button', {name:/1 active, 40%/})).toBeVisible();
});
