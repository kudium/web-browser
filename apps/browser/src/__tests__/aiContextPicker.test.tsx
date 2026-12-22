import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { AIContextPicker } from '../components/UI/AIContextPicker';

beforeEach(() => {
  Object.assign(global, {
    ResizeObserver: jest.fn(() => ({
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn(),
    })),
  });
});

it('keeps large tab lists bounded and attaches only a chosen context', async () => {
  const onAttach = jest.fn();
  const onFiles = jest.fn();
  const groups = [
    {
      id: 'work',
      name: 'Work',
      slug: 'work',
      tabs: Array.from({ length: 1000 }, (_, index) => ({
        id: `tab-${index}`,
        name: `Page ${index}`,
        slug: `page-${index}`,
        url: `https://example.com/${index}`,
        icon: '',
      })),
    },
  ];
  render(
    <Theme>
      <AIContextPicker
        groups={groups}
        tabs={[]}
        activeTabId="tab-0"
        disabled={false}
        filesDisabled={false}
        onAttach={onAttach}
        onFiles={onFiles}
      />
    </Theme>,
  );
  expect(
    screen.queryByLabelText('Search browser context'),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Attach context' }));
  await screen.findByLabelText('Search browser context');
  expect(screen.getAllByRole('button', { name: /Page \d/ })).toHaveLength(5);
  expect(onAttach).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'View more tabs' }));
  expect(screen.getAllByRole('button', { name: /Page \d/ })).toHaveLength(20);
  fireEvent.change(screen.getByLabelText('Search browser context'), {
    target: { value: 'Page 999' },
  });
  fireEvent.click(await screen.findByRole('button', { name: /Page 999/ }));
  expect(onAttach).toHaveBeenCalledWith({ kind: 'tab', id: 'tab-999' });
  fireEvent.click(screen.getByRole('button', { name: 'Attach context' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Upload files from computer' }),
  );
  expect(onFiles).toHaveBeenCalledTimes(1);
});

it('finds a hook by name or path and passes the exact reference without submitting', async () => {
  const onHook = jest.fn();
  const onAttach = jest.fn();
  const hooks = Array.from({ length: 6 }, (_, i) => ({
    id: String(i),
    name: 'Playlist ' + i,
    path: '/shows/' + i,
  }));
  render(
    <Theme>
      <AIContextPicker
        groups={[]}
        tabs={[]}
        disabled={false}
        filesDisabled={false}
        hooks={hooks}
        onHook={onHook}
        onAttach={onAttach}
        onFiles={jest.fn()}
      />
    </Theme>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Attach context' }));
  const field = await screen.findByLabelText('Search browser context');
  expect(screen.getAllByRole('button', { name: /Playlist/ })).toHaveLength(3);
  fireEvent.click(screen.getByRole('button', { name: 'View more hooks' }));
  expect(screen.getAllByRole('button', { name: /Playlist/ })).toHaveLength(6);
  fireEvent.change(field, { target: { value: '/shows/5' } });
  expect(
    await screen.findByRole('button', { name: /Playlist 5/ }),
  ).toBeVisible();
  expect(screen.queryByText('Playlist 0')).toBeNull();
  fireEvent.click(screen.getByText('Playlist 5'));
  expect(onHook).toHaveBeenCalledWith(hooks[5]);
  expect(onAttach).not.toHaveBeenCalled();
});

it('keeps the query when switching filters and browses other hooks only on request', async () => {
  const browseHooks = jest
    .fn()
    .mockResolvedValue([
      {
        name: 'Reading mode',
        id: 'read',
        tabId: 'page',
        origin: 'https://docs.example.org',
      },
    ]);
  const onHook = jest.fn();
  const groups = [
    {
      id: 'work',
      name: 'Reading',
      slug: 'reading',
      tabs: [
        {
          id: 'page',
          name: 'Reading list',
          url: 'https://docs.example.org/list',
          slug: 'list',
          icon: '',
        },
      ],
    },
  ];
  render(
    <Theme>
      <AIContextPicker
        groups={groups}
        tabs={[]}
        activeTabId="page"
        disabled={false}
        filesDisabled={false}
        onAttach={jest.fn()}
        onFiles={jest.fn()}
        onHook={onHook}
        browseHooks={browseHooks}
      />
    </Theme>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Attach context' }));
  const field = await screen.findByLabelText('Search browser context');
  fireEvent.change(field, { target: { value: 'reading' } });
  fireEvent.click(screen.getByRole('button', { name: 'Tabs' }));
  expect(screen.queryByText('@reading')).toBeNull();
  expect(await screen.findByText('Reading list')).toBeVisible();
  expect(browseHooks).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Hooks' }));
  expect(field).toHaveValue('reading');
  expect(await screen.findByText('Reading mode')).toBeVisible();
  expect(browseHooks).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(field, { key: 'ArrowDown' });
  expect(document.activeElement).toHaveTextContent('Reading mode');
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
  expect(field).toHaveFocus();
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(onHook).toHaveBeenCalledWith(expect.objectContaining({ id: 'read' }));
});
