import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  renderHook,
} from '@testing-library/react';
import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { browser } from '../browser/client';
import { SidebarPageColumns } from '../components/UI/SidebarPageColumns';
import { AssistantPageHeader } from '../components/UI/AssistantPageHeader';
import { PANEL_DRAG_MIME } from '../components/UI/SidebarPageLayoutContext';
import {
  nativeSidebarPage,
  useSidebarPages,
  type SidebarPage,
} from '../utils/hooks/useSidebarPages';
import { useSidebarPageDocks } from '../utils/hooks/useSidebarPageDocks';
import { useSidebarPageWidths } from '../utils/hooks/useSidebarPageWidths';
jest.mock('../browser/client', () => ({ browser: { nativeMenu: jest.fn() } }));
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  jest.clearAllMocks();
  Object.assign(global, {
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
});
it('reorders from the header by keyboard or drag without losing drafts and builds layout menus only on click', async () => {
  const balance = jest.fn(),
    reset = jest.fn();
  function Host({ panel }: { panel: SidebarPage }) {
    return (
      <>
        <AssistantPageHeader />
        <input aria-label={panel} />
      </>
    );
  }
  function Fixture() {
    const sidebar = useSidebarPages(false, 'assistant');
    return (
      <Theme>
        <button
          onClick={() => {
            sidebar.openPage('developer');
            sidebar.openPage('email');
          }}
        >
          Open
        </button>
        <SidebarPageColumns
          pages={sidebar.pages}
          onReorder={sidebar.reorder}
          onBalance={balance}
          onReset={reset}
        >
          <Host panel="developer" />
          <Host panel="email" />
        </SidebarPageColumns>
      </Theme>
    );
  }
  const view = render(<Fixture />);
  fireEvent.click(screen.getByText('Open'));
  const draft = screen.getByLabelText('developer');
  fireEvent.change(draft, { target: { value: 'Keep this' } });
  const order = () =>
    [
      ...view.container.querySelectorAll<HTMLElement>(
        '.sidebar-page-column:not([hidden])',
      ),
    ].map((node) => node.dataset.sidebarPage);
  expect(browser.nativeMenu).not.toHaveBeenCalled();
  fireEvent.keyDown(
    screen.getAllByRole('button', { name: 'Panel options' })[1],
    { altKey: true, key: 'ArrowLeft' },
  );
  expect(order()).toEqual(['email', 'developer']);
  const target = view.container.querySelector(
    '[data-sidebar-page="email"] .sidebar-page-retained-content',
  )!;
  fireEvent.dragStart(
    screen
      .getByLabelText('developer')
      .closest('[data-sidebar-page]')!
      .querySelector('.assistant-page-header')!,
    {
      dataTransfer: { setData: jest.fn() },
    },
  );
  fireEvent.drop(target, {
    dataTransfer: {
      getData: (mime: string) => (mime === PANEL_DRAG_MIME ? 'developer' : ''),
    },
  });
  expect(order()).toEqual(['developer', 'email']);
  expect(screen.getByLabelText('developer')).toBe(draft);
  expect(draft).toHaveValue('Keep this');
  (browser.nativeMenu as jest.Mock)
    .mockResolvedValueOnce('balance')
    .mockResolvedValueOnce('reset');
  await act(async () =>
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Panel options' })[0],
    ),
  );
  expect(balance).toHaveBeenCalledWith('right');
  await act(async () =>
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Panel options' })[0],
    ),
  );
  expect(reset).toHaveBeenCalledTimes(1);
});
it('keeps page-owned hooks in one stable area while extensions retain independent columns', () => {
  expect(
    nativeSidebarPage({
      id: 'hook-a',
      kind: 'hook',
      sourceId: 'a',
      key: 'hook:a',
    }),
  ).toBe('panels');
  expect(
    nativeSidebarPage({
      id: 'hook-b',
      kind: 'hook',
      sourceId: 'b',
      key: 'hook:b',
    }),
  ).toBe('panels');
  expect(
    nativeSidebarPage({ id: 'extension', kind: 'extension', key: 'extension' }),
  ).not.toBe('panels');
});

it('restores native page IDs, independent widths and docks in a new session and resets their preferences', () => {
  const page = nativeSidebarPage({
    id: 'extension:temporary',
    key: 'extension:profile-a:temporary',
  });
  const first = renderHook(() => ({
    pages: useSidebarPages(false, 'assistant'),
    widths: useSidebarPageWidths(),
    docks: useSidebarPageDocks('right'),
  }));
  act(() => {
    first.result.current.pages.openPage(page);
    first.result.current.widths.changeWidths({ [page]: 540 });
    first.result.current.docks.changeDock(page, 'bottom');
  });
  first.unmount();
  sessionStorage.clear();
  const restored = renderHook(() => ({
    pages: useSidebarPages(false, 'assistant'),
    widths: useSidebarPageWidths(),
    docks: useSidebarPageDocks('right'),
  }));
  expect(restored.result.current.pages.pages).toEqual([page]);
  expect(restored.result.current.widths.widths[page]).toBe(540);
  expect(restored.result.current.docks.position(page)).toBe('bottom');
  act(() => {
    restored.result.current.widths.resetWidths();
    restored.result.current.docks.resetDocks();
  });
  expect(restored.result.current.widths.widths).toEqual({});
  expect(restored.result.current.docks.position(page)).toBe('right');
});

it('drags the header between docks without remounting, protects controls and cancels stale drops', () => {
  const dragging = jest.fn();
  function Host({ panel }: { panel: SidebarPage }) {
    return (
      <>
        <AssistantPageHeader>
          <button aria-haspopup="dialog">Choose {panel} group</button>
        </AssistantPageHeader>
        <input aria-label={`${panel} content`} defaultValue="Draft" />
      </>
    );
  }
  function Fixture() {
    const sidebar = useSidebarPages(true, 'developer');
    const dock = useSidebarPageDocks('right');
    const [bottom, setBottom] = useState<HTMLDivElement | null>(null);
    const [left, setLeft] = useState<HTMLDivElement | null>(null),
      [top, setTop] = useState<HTMLDivElement | null>(null);
    return (
      <Theme>
        <button onClick={() => sidebar.openPage('email')}>Open Email</button>
        <button onClick={() => sidebar.closePage('developer')}>
          Hide Developer
        </button>
        <div className="browser-body">
          <aside data-testid="right-dock">
            <SidebarPageColumns
              pages={sidebar.visiblePages}
              onReorder={sidebar.reorder}
              pageDocks={dock.docks}
              onPageDockChange={dock.changeDock}
              onDraggingChange={dragging}
              bottomTarget={bottom}
              leftTarget={left}
              topTarget={top}
            >
              <Host panel="developer" />
              <Host panel="email" />
            </SidebarPageColumns>
          </aside>
          <aside data-testid="left-dock">
            <div ref={setLeft} />
          </aside>
          <aside data-testid="top-dock">
            <div ref={setTop} />
          </aside>
          <aside data-testid="bottom-dock">
            <div ref={setBottom} />
          </aside>
        </div>
      </Theme>
    );
  }
  const view = render(<Fixture />);
  fireEvent.click(screen.getByText('Open Email'));
  const draft = screen.getByLabelText('developer content');
  fireEvent.change(draft, { target: { value: 'Keep work' } });
  const header = () =>
    draft
      .closest('[data-sidebar-page]')!
      .querySelector('.assistant-page-header')!;
  const transfer = {
    types: [PANEL_DRAG_MIME],
    setData: jest.fn(),
    getData: () => 'developer',
  };
  expect(header()).toHaveAttribute('draggable', 'true');
  fireEvent.dragStart(header(), { dataTransfer: transfer });
  expect(
    view.container.querySelectorAll('[data-panel-dock-target]'),
  ).toHaveLength(4);
  fireEvent.dragEnd(header());
  dragging.mockClear();
  const picker = screen.getByText('Choose developer group');
  fireEvent.pointerDown(picker);
  expect(fireEvent.dragStart(header(), { dataTransfer: transfer })).toBe(false);
  expect(dragging).not.toHaveBeenCalled();
  fireEvent.pointerDown(header());
  fireEvent.dragStart(header(), { dataTransfer: transfer });
  expect(transfer.setData).toHaveBeenCalledWith(PANEL_DRAG_MIME, 'developer');
  expect(dragging).toHaveBeenLastCalledWith(true);
  fireEvent.drop(
    view.container.querySelector('[data-panel-dock-target="bottom"]')!,
    { dataTransfer: transfer },
  );
  expect(screen.getByTestId('bottom-dock')).toContainElement(draft);
  expect(screen.getByTestId('right-dock')).toContainElement(
    screen.getByLabelText('email content'),
  );
  expect(draft).toHaveValue('Keep work');
  expect(screen.getByLabelText('developer content')).toBe(draft);
  expect(dragging).toHaveBeenLastCalledWith(false);
  expect(
    view.container.querySelector('.sidebar-panel-drop-overlay'),
  ).toBeNull();
  fireEvent.dragStart(header(), { dataTransfer: transfer });
  fireEvent.drop(
    view.container.querySelector('[data-panel-dock-target="right"]')!,
    { dataTransfer: transfer },
  );
  expect(screen.getByTestId('right-dock')).toContainElement(draft);
  fireEvent.dragStart(header(), { dataTransfer: transfer });
  fireEvent.drop(
    view.container.querySelector('[data-panel-dock-target="bottom"]')!,
    { dataTransfer: transfer },
  );
  for (const dock of ['left', 'top', 'bottom']) {
    fireEvent.dragStart(header(), { dataTransfer: transfer });
    fireEvent.drop(
      view.container.querySelector(`[data-panel-dock-target="${dock}"]`)!,
      { dataTransfer: transfer },
    );
    expect(screen.getByTestId(`${dock}-dock`)).toContainElement(draft);
    expect(screen.getByLabelText('developer content')).toBe(draft);
    expect(draft).toHaveValue('Keep work');
  }
  const emailDraft = screen.getByLabelText('email content');
  const emailTransfer = { ...transfer, getData: () => 'email' };
  fireEvent.dragStart(
    emailDraft
      .closest('[data-sidebar-page]')!
      .querySelector('.assistant-page-header')!,
    { dataTransfer: emailTransfer },
  );
  fireEvent.drop(draft.closest('.sidebar-page-retained-content')!, {
    dataTransfer: emailTransfer,
  });
  expect(screen.getByTestId('bottom-dock')).toContainElement(emailDraft);
  expect(
    [
      ...screen
        .getByTestId('bottom-dock')
        .querySelectorAll<HTMLElement>('[data-sidebar-page]'),
    ].map((column) => column.dataset.sidebarPage),
  ).toEqual(['email', 'developer']);
  expect(screen.getByLabelText('email content')).toBe(emailDraft);
  fireEvent.dragStart(header(), { dataTransfer: transfer });
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(
    view.container.querySelector('.sidebar-panel-drop-overlay'),
  ).toBeNull();
  fireEvent.dragStart(header(), { dataTransfer: transfer });
  fireEvent.click(screen.getByText('Hide Developer'));
  expect(dragging).toHaveBeenLastCalledWith(false);
  expect(
    view.container.querySelector('.sidebar-panel-drop-overlay'),
  ).toBeNull();
  expect(screen.getByLabelText('email content')).toBeInTheDocument();
});
