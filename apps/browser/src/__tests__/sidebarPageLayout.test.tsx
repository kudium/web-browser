import '@testing-library/jest-dom';
import {
  act,
  createEvent,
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
/** Lay the docks out around a website and drop at a point, as a pointer would. */
function dropAt(
  element: Element,
  point: { clientX: number; clientY: number },
  dataTransfer: object,
) {
  const box = (left: number, top: number, right: number, bottom: number) =>
    ({
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
    }) as DOMRect;
  jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function measure(this: HTMLElement) {
      const dock = this.closest<HTMLElement>('[data-testid$="-dock"]')?.dataset
        .testid;
      if (!this.matches('.sidebar-page-column')) return box(400, 300, 800, 700);
      const row = this.closest(
        '[data-testid$="-dock"], .sidebar-page-columns',
      )!;
      const peers = [
        ...row.querySelectorAll('.sidebar-page-column:not([hidden])'),
      ];
      const start = peers.indexOf(this) * 200;
      if (dock === 'left-dock') return box(start, 0, start + 192, 1000);
      if (dock === 'top-dock') return box(400 + start, 0, 592 + start, 292);
      if (dock === 'bottom-dock')
        return box(400 + start, 708, 592 + start, 1000);
      return box(808 + start, 0, 1000 + start, 1000);
    });
  const event = createEvent.drop(element, { dataTransfer });
  Object.defineProperties(event, {
    clientX: { value: point.clientX },
    clientY: { value: point.clientY },
  });
  fireEvent(element, event);
  jest.mocked(HTMLElement.prototype.getBoundingClientRect).mockRestore();
}
const edge = {
  left: { clientX: 410, clientY: 500 },
  right: { clientX: 790, clientY: 500 },
  top: { clientX: 600, clientY: 310 },
  bottom: { clientX: 600, clientY: 690 },
};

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
  dropAt(
    target,
    { clientX: 820, clientY: 500 },
    {
      getData: (mime: string) => (mime === PANEL_DRAG_MIME ? 'developer' : ''),
    },
  );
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
  const body = () => view.container.querySelector('.browser-body')!;
  expect(header()).toHaveAttribute('draggable', 'true');
  fireEvent.dragStart(header(), { dataTransfer: transfer });
  expect(
    view.container.querySelector('.sidebar-panel-drop-overlay'),
  ).toBeInTheDocument();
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
  dropAt(body(), edge.bottom, transfer);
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
  dropAt(body(), edge.right, transfer);
  expect(screen.getByTestId('right-dock')).toContainElement(draft);
  fireEvent.dragStart(header(), { dataTransfer: transfer });
  dropAt(body(), edge.bottom, transfer);
  for (const dock of ['left', 'top', 'bottom'] as const) {
    fireEvent.dragStart(header(), { dataTransfer: transfer });
    dropAt(body(), edge[dock], transfer);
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
  dropAt(draft, { clientX: 420, clientY: 900 }, emailTransfer);
  expect(screen.getByTestId('bottom-dock')).toContainElement(emailDraft);
  expect(
    [
      ...screen
        .getByTestId('bottom-dock')
        .querySelectorAll<HTMLElement>('[data-sidebar-page]'),
    ].map((column) => column.dataset.sidebarPage),
  ).toEqual(['email', 'developer']);
  expect(screen.getByLabelText('email content')).toBe(emailDraft);
  // The far half of a panel places the dragged one after it.
  fireEvent.dragStart(
    emailDraft
      .closest('[data-sidebar-page]')!
      .querySelector('.assistant-page-header')!,
    { dataTransfer: emailTransfer },
  );
  dropAt(draft, { clientX: 780, clientY: 900 }, emailTransfer);
  expect(
    [
      ...screen
        .getByTestId('bottom-dock')
        .querySelectorAll<HTMLElement>('[data-sidebar-page]'),
    ].map((column) => column.dataset.sidebarPage),
  ).toEqual(['developer', 'email']);
  // Changing side keeps the dropped order even when the saved order is unchanged.
  fireEvent.dragStart(header(), { dataTransfer: transfer });
  dropAt(body(), edge.right, transfer);
  fireEvent.dragStart(header(), { dataTransfer: transfer });
  dropAt(emailDraft, { clientX: 420, clientY: 900 }, transfer);
  expect(
    [
      ...screen
        .getByTestId('bottom-dock')
        .querySelectorAll<HTMLElement>('[data-sidebar-page]'),
    ].map((column) => column.dataset.sidebarPage),
  ).toEqual(['developer', 'email']);
  expect(screen.getByLabelText('developer content')).toBe(draft);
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
