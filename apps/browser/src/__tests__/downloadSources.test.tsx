import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { Downloads } from '../components/View/Downloads/Downloads';
import { browser } from '../browser/client';
import type { DownloadRecord } from '../browser/downloads';

jest.mock('../browser/client', () => ({
  browser: {
    downloads: jest.fn(),
    downloadThumbnail: jest.fn().mockResolvedValue(null),
    downloadRecovery: jest
      .fn()
      .mockResolvedValue({ status: 'none', canReveal: false }),
    onDownloads: jest.fn(() => () => {}),
    onShortcut: jest.fn(() => () => {}),
  },
}));
const record = (id: string, aiManaged?: boolean): DownloadRecord => ({
  id,
  aiManaged,
  name: `${id}.jpg`,
  path: `/private/${id}.jpg`,
  mime: 'image/jpeg',
  startedAt: Date.now(),
  receivedBytes: 100,
  totalBytes: 100,
  state: 'completed',
  paused: false,
});

it.each([true, false])(
  'filters shared history by source and keeps live updates (embedded=%s)',
  async (embedded) => {
    const initial = [record('user'), record('agent', true)];
    jest.mocked(browser.downloads).mockResolvedValue(initial);
    render(
      <Theme>
        <Downloads embedded={embedded} />
      </Theme>,
    );
    expect(
      await screen.findByRole('button', { name: 'user.jpg' }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'agent.jpg' })).toBeVisible();
    expect(screen.getByText('AI download · Images · 100 B')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Download source'), {
      target: { value: 'AI' },
    });
    expect(screen.queryByRole('button', { name: 'user.jpg' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Search downloads'), {
      target: { value: 'new' },
    });
    expect(screen.queryByRole('button', { name: 'agent.jpg' })).toBeNull();
    const update = jest.mocked(browser.onDownloads).mock.calls.at(-1)![0];
    act(() =>
      update([...initial, record('new-agent', true), record('new-user')]),
    );
    expect(screen.getByRole('button', { name: 'new-agent.jpg' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'new-user.jpg' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Download source'), {
      target: { value: 'User' },
    });
    expect(screen.getByRole('button', { name: 'new-user.jpg' })).toBeVisible();
    fireEvent.change(screen.getByLabelText('Filter downloads'), {
      target: { value: 'Documents' },
    });
    expect(screen.queryByRole('button', { name: 'new-user.jpg' })).toBeNull();
  },
);

it('uses the existing file actions for AI downloads', async () => {
  jest.mocked(browser.downloads).mockResolvedValue([record('agent', true)]);
  render(
    <Theme>
      <Downloads embedded />
    </Theme>,
  );
  const agent = await screen.findByRole('button', { name: 'agent.jpg' });
  await act(async () => { fireEvent.click(agent); });
  expect(browser.downloads).toHaveBeenLastCalledWith('open-file', 'agent');
});

it('drags completed downloads by opaque ID and does not drag unfinished files', async () => {
  jest
    .mocked(browser.downloads)
    .mockResolvedValue([
      record('agent', true),
      { ...record('active'), state: 'progressing', active: true },
    ]);
  render(
    <Theme>
      <Downloads embedded />
    </Theme>,
  );
  const file = (
    await screen.findByRole('button', { name: 'agent.jpg' })
  ).closest('li')!;
  expect(file).toHaveAttribute('draggable', 'true');
  fireEvent.pointerEnter(file);
  expect(browser.downloads).toHaveBeenLastCalledWith('prepare-drag', 'agent');
  fireEvent.dragStart(file);
  expect(browser.downloads).toHaveBeenLastCalledWith('drag', 'agent');
  expect(
    screen.getByRole('button', { name: 'active.jpg' }).closest('li'),
  ).toHaveAttribute('draggable', 'false');
});

it('bounds thumbnail requests and stops queued work when filtering the list', async () => {
  const resolvers: ((value: null) => void)[] = [];
  jest.mocked(browser.downloadThumbnail).mockClear();
  jest
    .mocked(browser.downloadThumbnail)
    .mockImplementation(() => new Promise((resolve) => resolvers.push(resolve)));
  jest
    .mocked(browser.downloads)
    .mockResolvedValue(
      Array.from({ length: 20 }, (_, i) => record(`file-${i}`)),
    );
  render(
    <Theme>
      <Downloads embedded />
    </Theme>,
  );
  await screen.findByRole('button', { name: 'file-0.jpg' });
  expect(browser.downloadThumbnail).toHaveBeenCalledTimes(4);
  await act(async () => resolvers[0](null));
  expect(browser.downloadThumbnail).toHaveBeenCalledTimes(5);
  fireEvent.change(screen.getByLabelText('Search downloads'), {
    target: { value: 'no match' },
  });
  await act(async () => resolvers.slice(1).forEach((done) => done(null)));
  expect(browser.downloadThumbnail).toHaveBeenCalledTimes(5);
  jest.mocked(browser.downloadThumbnail).mockResolvedValue(null);
});

it.each([true, false])('confirms deletion across filters and allows cancellation (embedded=%s)', async embedded => {
  const downloads = jest.mocked(browser.downloads);
  downloads.mockClear().mockResolvedValue([record('user'), record('agent', true)]);
  render(<Theme><Downloads embedded={embedded} /></Theme>);
  await screen.findByRole('button', { name: 'user.jpg' });
  fireEvent.change(screen.getByLabelText('Download source'), { target: { value: 'User' } });
  const open = screen.getByRole('button', { name: 'Clear downloads' });
  fireEvent.click(open);
  expect(await screen.findByText(/deletes AI downloads/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(downloads).toHaveBeenCalledTimes(1);
  fireEvent.click(open);
  const confirm = screen.getAllByRole('button', { name: 'Clear downloads' }).at(-1)!;
  downloads.mockRejectedValueOnce(new Error('Some AI files are in use.'));
  fireEvent.click(confirm);
  expect(await screen.findByText('Some AI files are in use.')).toBeVisible();
  expect(downloads).toHaveBeenLastCalledWith('clear', undefined);
});

it('keeps live completion ahead of a stale history read and stops waiting and paused indicators', async () => {
  const pending: DownloadRecord = {...record('file'), state:'progressing', active:true, totalBytes:0};
  jest.mocked(browser.downloads).mockResolvedValue([pending]);
  render(<Theme><Downloads embedded /></Theme>);
  const update = jest.mocked(browser.onDownloads).mock.calls.at(-1)![0];
  await act(async () => { update([record('file')]); });
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.getByRole('button',{name:'file.jpg'})).toBeEnabled();
  act(() => update([{...pending, awaitingSaveLocation:true}]));
  expect(screen.queryByRole('progressbar')).toBeNull();
  act(() => update([{...pending, paused:true}]));
  expect(screen.queryByRole('progressbar')).toBeNull();
  act(() => update([pending]));
  expect(screen.getByRole('progressbar')).toBeVisible();
});

it('keeps completion when Resume returns an older progress snapshot', async () => {
  const file = record('resumed');
  const interrupted: DownloadRecord = {...file, state:'interrupted', active:true, resumable:true};
  jest.mocked(browser.downloads).mockResolvedValueOnce([interrupted])
    .mockResolvedValueOnce([{...interrupted, state:'progressing'}]);
  render(<Theme><Downloads embedded /></Theme>);
  const resume = await screen.findByRole('button', {name:'Resume resumed.jpg'});
  expect(resume.querySelector('.lucide-play')).toBeTruthy();
  const update = jest.mocked(browser.onDownloads).mock.calls.at(-1)![0];
  await act(async () => {
    fireEvent.click(resume);
    update([file]);
  });
  expect(browser.downloads).toHaveBeenCalledWith('resume', file.id);
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.getByRole('button',{name:file.name})).toBeEnabled();
});

it('limits Active to transfers in progress and shows resume and stall feedback', async () => {
  const live = (id: string): DownloadRecord => ({
    ...record(id), active: true, state: 'progressing', receivedBytes: 1,
  });
  const stopped = { ...live('partial'), state: 'interrupted' as const, active: false };
  jest.mocked(browser.downloads).mockResolvedValue([
    live('running'),
    { ...live('waiting'), awaitingSaveLocation: true },
    { ...live('paused'), paused: true },
    { ...live('interrupted'), state: 'interrupted' },
    { ...live('idle'), stalled: true },
    { ...stopped, resuming: true },
    { ...stopped, id: 'failed', name: 'failed.jpg', resumeFailed: true, resumable: true },
  ]);
  render(<Theme><Downloads embedded /></Theme>);
  expect(await screen.findByText('Waiting for data')).toBeVisible();
  expect(screen.getByText('Resuming…')).toBeVisible();
  expect(screen.getByText('Resume timed out. Try again.')).toBeVisible();
  expect(screen.getByRole('button', {name: 'Remove partial.jpg from history'})).toBeDisabled();
  expect(screen.getByRole('button', {name: 'Resume failed.jpg'})).toBeEnabled();
  fireEvent.change(screen.getByLabelText('Filter downloads'), { target: { value: 'Active' } });
  expect(screen.getByRole('button', {name: 'running.jpg'})).toBeVisible();
  expect(document.querySelectorAll('.download-library-row')).toHaveLength(1);
});
