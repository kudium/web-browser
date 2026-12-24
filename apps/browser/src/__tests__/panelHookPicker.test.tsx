import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { SidebarPanels } from '../components/UI/SidebarPanels';
import { EMPTY_SIDEBAR_PANELS } from '../browser/sidebarPanels';
import { browser } from '../browser/client';
import { RECENT_TABS_PANEL_ID, SIDEBAR_PANEL_SELECTION_KEY } from '../browser/sidebarPanels';
import type { IApp } from '../types';
jest.mock('../utils/hooks/useAppList', () => ({
  useAppList: () => ({
    appList: [
      {
        id: 'current-page',
        name: 'Current page',
        url: 'https://example.com',
        sessionId: 'current-group',
      },
    ],
    lastIndex: 0,
  }),
}));
jest.mock('../browser/client', () => ({
  browser: { sidebarPanels: jest.fn(async () => ({})) },
}));
beforeAll(() => {
  global.ResizeObserver = jest.fn(() => ({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  })) as any;
});
beforeEach(() => { localStorage.clear(); jest.clearAllMocks(); });

const recentSource = {
  read: jest.fn(() => [{ id: 'visited', name: 'Visited tab', url: 'https://visited.example', icon: '', sessionId: 'work' }] as IApp[]),
  subscribe: () => () => {}, getSnapshot: () => 0, onSelect: jest.fn(),
};
it('defaults to Recent tabs and switches through the shared picker without destroying a native panel', async () => {
  window.electron = { browser: { tooltip: jest.fn(), nativeMenu: jest.fn() }, platform: 'darwin' } as any;
  const view = render(<Theme><SidebarPanels active onClose={() => {}} state={EMPTY_SIDEBAR_PANELS} recentTabs={recentSource} /></Theme>);
  const nativeSlot = view.container.querySelector('.sidebar-feature-content');
  expect(nativeSlot).not.toBeVisible();
  expect(screen.getByRole('button', { name: /Visited tab/ })).toBeInTheDocument();
  const state = { ...EMPTY_SIDEBAR_PANELS, panels: [{ id: 'plugin', key: 'saved-plugin', title: 'Plugin', kind: 'hook' as const }], activeId: 'plugin' };
  view.rerender(<Theme><SidebarPanels active onClose={() => {}} state={state} recentTabs={recentSource} /></Theme>);
  expect(screen.getByRole('button', { name: /Visited tab/ })).toBeInTheDocument();
  expect(browser.sidebarPanels).toHaveBeenCalledWith({ action: 'layout', id: 'plugin', bounds: null });
  fireEvent.click(screen.getByRole('button', { name: 'Sidebar panel' }));
  fireEvent.click(await screen.findByRole('option', { name: /Plugin/ }));
  expect(browser.sidebarPanels).toHaveBeenCalledWith({ action: 'activate', id: 'plugin' });
  expect(screen.queryByRole('button', { name: /Visited tab/ })).not.toBeInTheDocument();
  expect(nativeSlot).toBeVisible();
  expect(view.container.querySelector('.sidebar-feature-content')).toBe(nativeSlot);
  expect(localStorage.getItem(SIDEBAR_PANEL_SELECTION_KEY)).toBe('saved-plugin');
  fireEvent.click(screen.getByRole('button', { name: 'Sidebar panel' }));
  fireEvent.click(await screen.findByRole('option', { name: /Recent tabs/ }));
  expect(screen.getByRole('button', { name: /Visited tab/ })).toBeInTheDocument();
  expect(localStorage.getItem(SIDEBAR_PANEL_SELECTION_KEY)).toBe(RECENT_TABS_PANEL_ID);
  expect(nativeSlot).not.toBeVisible();
  expect(view.container.querySelector('.sidebar-feature-content')).toBe(nativeSlot);
  expect((browser.sidebarPanels as jest.Mock).mock.calls.some(([input]) => input.action === 'close')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: /Visited tab/ }));
  expect(recentSource.onSelect).toHaveBeenCalledWith('visited');
  view.rerender(<Theme><SidebarPanels active onClose={() => {}} state={{ ...state, openRequest: 1 }} recentTabs={recentSource} /></Theme>);
  expect(screen.queryByRole('button', { name: /Visited tab/ })).not.toBeInTheDocument();
  expect(localStorage.getItem(SIDEBAR_PANEL_SELECTION_KEY)).toBe('saved-plugin');
});

it('restores the saved built-in selection and applies the existing tab group filter', () => {
  localStorage.setItem(SIDEBAR_PANEL_SELECTION_KEY, RECENT_TABS_PANEL_ID);
  window.electron = { browser: { tooltip: jest.fn(), nativeMenu: jest.fn() }, platform: 'darwin' } as any;
  render(<Theme><SidebarPanels active onClose={() => {}} state={{ ...EMPTY_SIDEBAR_PANELS, activeId: 'plugin', targetGroup: 'work' }} recentTabs={recentSource} /></Theme>);
  expect(recentSource.read).toHaveBeenCalledWith('work');
  expect(screen.getByRole('button', { name: /Visited tab/ })).toBeInTheDocument();
});

it('keeps Recent tabs selected while an independent extension opens its own column', async () => {
  window.electron = { browser: { tooltip: jest.fn(), nativeMenu: jest.fn() }, platform: 'darwin' } as any;
  render(<Theme><SidebarPanels active onClose={() => {}} state={{ ...EMPTY_SIDEBAR_PANELS, openedPanels: [], panels: [{ id: 'plugin', title: 'Plugin', kind: 'extension' }] }} recentTabs={recentSource} /></Theme>);
  fireEvent.click(screen.getByRole('button', { name: 'Sidebar panel' }));
  fireEvent.click(await screen.findByRole('option', { name: /Plugin/ }));
  expect(browser.sidebarPanels).toHaveBeenCalledWith({ action: 'activate', id: 'plugin' });
  expect(screen.getByRole('button', { name: /Visited tab/ })).toBeInTheDocument();
});
it('merges a current output with its hook and runs from the row, even with another target group', async () => {
  const request = jest.fn(async input => input.action === 'panel-hooks' ? {
    tabId: 'current-page', url: 'https://example.com/',
    choices: [
      { id: 'reader', hookId: 'global:all:reader', name: 'Reader', enabled: true, allGroups: true },
      { id: 'reader', hookId: 'global:reader', name: 'Reader', enabled: false, allGroups: false },
    ],
  } : null);
  window.electron = { hookMarketplace: { request }, browser: { tooltip: jest.fn(), nativeMenu: jest.fn() }, platform: 'darwin' } as any;
  render(<Theme><SidebarPanels active onClose={() => {}} state={{
    ...EMPTY_SIDEBAR_PANELS, targetGroup: 'other', activeId: 'existing',
    panels: [{ id: 'existing', title: 'Reader', kind: 'hook', hookId: 'global:all:reader', sourceId: 'current-page' }],
  }} /></Theme>);
  const open = () => fireEvent.click(screen.getByRole('button', {name:'Sidebar panel'}));
  expect(request).not.toHaveBeenCalled();
  open();
  const merged = await screen.findByRole('option', {name:/Reader.*Run again/});
  expect(screen.getAllByRole('option', {name:/Reader/})).toHaveLength(2);
  expect(screen.queryByRole('button', {name:'Global hooks'})).toBeNull();
  fireEvent.click(merged);
  expect(request).toHaveBeenCalledWith({ action:'global-run', id:'@current-page', hookId:'global:all:reader',
    allGroups:true, expectedTabId:'current-page', expectedURL:'https://example.com/' });
  open();
  const enable = await screen.findByRole('option', {name:/Enable here and run/});
  fireEvent.click(enable);
  expect(request).toHaveBeenCalledWith(expect.objectContaining({action:'global-run',hookId:'global:reader',allGroups:false}));
});

it('searches page hooks and manages blocked choices without running them', async () => {
  const request = jest.fn(async input => input.action === 'panel-hooks' ? {
    tabId:'current-page', url:'https://example.com/', choices:[
      {id:'auto', name:'Auto reader', enabled:false, allGroups:true, hookId:'global:all:auto', manageOnly:'Global hooks are off'},
    ],
  } : null);
  window.electron = { hookMarketplace:{request},browser:{tooltip:jest.fn(),nativeMenu:jest.fn()},platform:'darwin' } as any;
  render(<Theme><SidebarPanels active onClose={()=>{}} state={EMPTY_SIDEBAR_PANELS} /></Theme>);
  fireEvent.click(screen.getByRole('button',{name:'Sidebar panel'}));
  const input = await screen.findByRole('combobox');
  fireEvent.change(input,{target:{value:'reader'}});
  expect(await screen.findByRole('option',{name:/Auto reader/})).toHaveTextContent('Manage');
  fireEvent.keyDown(input,{key:'Enter'});
  expect(request).toHaveBeenCalledWith({action:'global-editor-open',id:'@current-page',hookId:'auto',allGroups:true});
  expect(request.mock.calls.some(([item])=>item.action==='global-run')).toBe(false);
});

it('routes compact header navigation through the shared panel registry', () => {
  window.electron = { hookMarketplace: { request: jest.fn() }, browser: { tooltip: jest.fn(), nativeMenu: jest.fn() }, platform: 'darwin' } as any;
  const view = render(<Theme><SidebarPanels active onClose={() => {}} state={{ ...EMPTY_SIDEBAR_PANELS, canGoBack: true, canGoForward: false }} /></Theme>);
  expect(screen.getByRole('button', { name: 'Next panel' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Previous panel' }));
  expect(browser.sidebarPanels).toHaveBeenCalledWith({ action: 'back' });
  view.rerender(<Theme><SidebarPanels active onClose={() => {}} state={{ ...EMPTY_SIDEBAR_PANELS, canGoBack: false, canGoForward: true }} /></Theme>);
  expect(screen.getByRole('button', { name: 'Previous panel' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Next panel' }));
  expect(browser.sidebarPanels).toHaveBeenCalledWith({ action: 'forward' });
  view.rerender(<Theme><SidebarPanels active onClose={() => {}} state={EMPTY_SIDEBAR_PANELS} /></Theme>);
  expect(screen.queryByRole('button', { name: 'Previous panel' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Next panel' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Sidebar panel' })).toBeInTheDocument();

});
