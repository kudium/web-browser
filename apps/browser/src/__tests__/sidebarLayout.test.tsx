import { act, renderHook } from '@testing-library/react';
import { useSidebarLayout } from '../utils/hooks/useSidebarLayout';
import type {
  SidebarLayoutMode,
  SidebarPage,
} from '../utils/hooks/useSidebarPages';

beforeEach(() => localStorage.clear());
const pages: SidebarPage[] = ['assistant', 'developer', 'email'];

it('uses a shared single-panel frame while preserving independent multiple-panel settings and restart preferences', () => {
  localStorage.setItem(
    'kudium-sidebar-page-docks',
    JSON.stringify({ assistant: 'left', developer: 'top', email: 'bottom' }),
  );
  localStorage.setItem(
    'kudium-sidebar-page-widths',
    JSON.stringify({ assistant: 420, developer: 700, email: 500 }),
  );
  localStorage.setItem('kudium-panel-height', '350');
  localStorage.setItem('kudium-panel-top-height', '260');
  const view = renderHook(
    ({ mode, page }: { mode: SidebarLayoutMode; page: SidebarPage }) =>
      useSidebarLayout({ pages, activePage: page, layoutMode: mode }),
    { initialProps: { mode: 'multiple', page: 'assistant' } },
  );
  view.rerender({ mode: 'single', page: 'assistant' });
  expect(view.result.current.widths).toEqual({
    assistant: 420,
    developer: 420,
    email: 420,
  });
  expect(view.result.current.docks).toEqual({
    assistant: 'left',
    developer: 'left',
    email: 'left',
  });
  act(() => {
    view.result.current.changeDock('assistant', 'bottom');
    view.result.current.changeWidths({ assistant: 530 });
    view.result.current.changeHeight('bottom', 280);
  });
  for (const page of ['developer', 'email', 'assistant'] as const) {
    view.rerender({ mode: 'single', page });
    expect(view.result.current.position(page)).toBe('bottom');
    expect(view.result.current.widths[page]).toBe(530);
    expect(view.result.current.bottomHeight).toBe(280);
  }
  view.rerender({ mode: 'multiple', page: 'developer' });
  expect(view.result.current.widths).toEqual({
    assistant: 420,
    developer: 700,
    email: 500,
  });
  expect(view.result.current.docks).toEqual({
    assistant: 'left',
    developer: 'top',
    email: 'bottom',
  });
  expect(view.result.current.topHeight).toBe(260);
  expect(view.result.current.bottomHeight).toBe(350);
  view.unmount();
  const restored = renderHook(() =>
    useSidebarLayout({ pages, activePage: 'email', layoutMode: 'single' }),
  );
  expect(restored.result.current.position('email')).toBe('bottom');
  expect(restored.result.current.widths.email).toBe(530);
  expect(restored.result.current.bottomHeight).toBe(280);
});

it('keeps a shared frame at every dock and resets both layout modes without losing available pages', () => {
  const view = renderHook(
    ({ mode }: { mode: SidebarLayoutMode }) =>
      useSidebarLayout({ pages, activePage: 'developer', layoutMode: mode }),
    { initialProps: { mode: 'single' } },
  );
  for (const position of ['left', 'right', 'top', 'bottom'] as const) {
    act(() => {
      view.result.current.changeDock('developer', position);
      view.result.current.changeWidths({ developer: 460 });
    });
    expect(pages.map((page) => view.result.current.position(page))).toEqual([
      position,
      position,
      position,
    ]);
    expect(pages.map((page) => view.result.current.widths[page])).toEqual([
      460, 460, 460,
    ]);
  }
  act(() => view.result.current.resetLayout());
  expect(view.result.current.position('developer')).toBe('right');
  expect(view.result.current.widths.developer).toBe(368);
  expect(view.result.current.bottomHeight).toBe(320);
  view.rerender({ mode: 'multiple' });
  expect(view.result.current.docks).toEqual({});
  expect(view.result.current.widths).toEqual({});
  expect(view.result.current.topHeight).toBe(320);
});

it('waits for an available panel before seeding a restored single-panel layout', () => {
  localStorage.setItem(
    'kudium-sidebar-page-docks',
    JSON.stringify({ developer: 'left' }),
  );
  localStorage.setItem(
    'kudium-sidebar-page-widths',
    JSON.stringify({ developer: 510 }),
  );
  const view = renderHook(
    ({ available }: { available: SidebarPage[] }) =>
      useSidebarLayout({
        pages: available,
        activePage: 'developer',
        layoutMode: 'single',
      }),
    { initialProps: { available: [] as SidebarPage[] } },
  );
  expect(localStorage.getItem('kudium-single-panel-layout')).toBeNull();
  view.rerender({ available: ['developer'] });
  expect(view.result.current.position('developer')).toBe('left');
  expect(view.result.current.widths.developer).toBe(510);
});
