import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useSidebarPages, nativeSidebarPage } from '../utils/hooks/useSidebarPages';
import { useSidebarPageTabs } from '../components/UI/SidebarPageTabs';
import { SidebarPanels } from '../components/UI/SidebarPanels';
import { browser } from '../browser/client';

jest.mock('../components/UI/DevicesPanel', () => ({
  DevicesPanel: ({ active }: { active: boolean }) => (
    <input aria-label="Device session" disabled={!active} />
  ),
}));
jest.mock('../browser/client', () => ({
  browser: { sidebarPanels: jest.fn().mockResolvedValue({}) },
}));
jest.mock('../utils/hooks/useAppList', () => ({
  useAppList: () => ({ appList: [], lastIndex: -1 }),
}));
jest.mock('../components/UI/AssistantPageHeader', () => ({
  AssistantPageHeader: ({ children }: any) => <header>{children}</header>,
}));
jest.mock('../components/UI/GroupPicker', () => ({
  GroupPicker: ({ label, header, options, onChange, disabled }: any) =>
    label === 'Sidebar panel' ? (
      <div>
        {header}
        {options.map((option: any) => (
          <button
            key={option.id}
            disabled={disabled}
            onClick={() => onChange(option.id)}
          >
            {option.name}
          </button>
        ))}
      </div>
    ) : null,
}));

beforeEach(() => {
  global.ResizeObserver = class {
    observe() {}
    disconnect() {}
  } as any;
  localStorage.clear();
  Object.assign(window, {
    electron: {
      ipcRenderer: { on: jest.fn(() => () => {}), sendMessage: jest.fn() },
    },
  });
  (browser.sidebarPanels as jest.Mock).mockClear();
});


const content = (header: (children: any) => any, active: boolean) => <div aria-label="Built-in Autofill">{header(<span>Autofill group</span>)}<input aria-label="Retained search" /><span>{active ? 'Autofill active' : 'Autofill paused'}</span></div>;

test('Autofill opens inside the existing Panels area with the shared header', () => {
  const { container } = render(<SidebarPanels state={{ panels: [], openRequest: 0 }} active onClose={() => {}} renderAutofill={content} />);
  expect(screen.getAllByRole('button')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Autofill' }));
  expect(screen.getByLabelText('Built-in Autofill')).toBeVisible();
  expect(container.querySelectorAll('header')).toHaveLength(1);
  expect(container.querySelectorAll('.sidebar-feature-pane')).toHaveLength(1);
  expect(screen.getByText('Autofill active')).toBeVisible();
  expect(localStorage.getItem('kudium-sidebar-panel-selection')).toBe('autofill');
  expect(browser.sidebarPanels).not.toHaveBeenCalled();
});

test('switching between extension and Autofill retains the form and uses native selection', () => {
  const { container } = render(<SidebarPanels state={{ panels: [{ id: 'bitwarden', title: 'Bitwarden', kind: 'extension' }], activeId: 'bitwarden', openRequest: 0 }} active onClose={() => {}} renderAutofill={content} />);
  expect(screen.getAllByRole('button')).toHaveLength(2);
  (browser.sidebarPanels as jest.Mock).mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'Autofill' }));
  expect(container.querySelector('.sidebar-feature-content')).not.toBeVisible();
  expect((browser.sidebarPanels as jest.Mock).mock.calls.every(([request]) => request.action === 'layout')).toBe(true);
  fireEvent.change(screen.getByLabelText('Retained search'), { target: { value: 'Atlas' } });
  fireEvent.click(screen.getByRole('button', { name: 'Bitwarden' }));
  expect(browser.sidebarPanels).toHaveBeenCalledWith({ action: 'activate', id: 'bitwarden' });
  expect(screen.getByLabelText('Built-in Autofill')).not.toBeVisible();
  expect(screen.getByText('Autofill paused')).not.toBeVisible();
  fireEvent.click(screen.getAllByRole('button', { name: 'Autofill' })[0]);
  expect(screen.getByLabelText('Retained search')).toHaveValue('Atlas');
});

test('saved Autofill selection restores inside the same host', () => {
  localStorage.setItem('kudium-sidebar-panel-selection', 'autofill');
  render(<SidebarPanels state={{ panels: [], openRequest: 0 }} active onClose={() => {}} renderAutofill={content} />);
  expect(screen.getByLabelText('Built-in Autofill')).toBeVisible();
});

test('extension pickers reveal the existing React host without replacing native content', () => {
  const open = jest.fn();
  render(<SidebarPanels state={{panels:[],openRequest:0}} active onClose={() => {}} onOpenAutofill={open} />);
  fireEvent.click(screen.getByRole('button', { name: 'Autofill' }));
  expect(open).toHaveBeenCalledTimes(1);
  expect(browser.sidebarPanels).not.toHaveBeenCalled();
});

test('a reveal request selects Autofill in an already mounted Panels host', () => {
  const view = render(<SidebarPanels state={{panels:[],openRequest:0}} active onClose={() => {}} renderAutofill={content} />);
  expect(screen.queryByLabelText('Built-in Autofill')).toBeNull();
  view.rerender(<SidebarPanels state={{panels:[],openRequest:0}} active onClose={() => {}} renderAutofill={content} autofillRequest={1} />);
  expect(screen.getByLabelText('Built-in Autofill')).toBeVisible();
});

test('pinned keyboard switching retains search, recent scroll and focus across headers', () => {
  HTMLElement.prototype.scrollIntoView = jest.fn();
  localStorage.setItem('kudium-sidebar-panel-pins', '["autofill","builtin:recent-tabs"]');
  const {container} = render(<SidebarPanels state={{panels:[],openRequest:0}} active onClose={() => {}} renderAutofill={content} recentTabs={{read:()=>[],subscribe:()=>()=>{},getSnapshot:()=>0,onSelect:()=>{}}} />);
  const recent = container.querySelector<HTMLElement>('.recent-tabs-panel')!;
  recent.scrollTop = 123;
  fireEvent.click(container.querySelector('.pinned-panel-tabs button')!);
  fireEvent.change(screen.getByLabelText('Retained search'), {target:{value:'Atlas'}});
  fireEvent.keyDown(container.querySelector('.pinned-panel-tabs button')!, {key:'ArrowRight'});
  expect(document.activeElement).toHaveTextContent('Recent tabs');
  expect(container.querySelector('.recent-tabs-panel')).toBe(recent);
  expect(recent.scrollTop).toBe(123);
  fireEvent.keyDown(document.activeElement!, {key:'ArrowLeft'});
  expect(document.activeElement).toHaveTextContent('Autofill');
  expect(screen.getByLabelText('Retained search')).toHaveValue('Atlas');
});

test('extension pickers expose Recent tabs and route it to the shared host', () => {
  const open = jest.fn();
  render(<SidebarPanels state={{panels:[{id:'bitwarden',title:'Bitwarden',kind:'extension'}],activeId:'bitwarden',openRequest:0}} active onClose={() => {}} onOpenAutofill={() => {}} onOpenRecentTabs={open} />);
  expect(screen.getAllByRole('button')).toHaveLength(3);
  fireEvent.click(screen.getByRole('button', {name:'Recent tabs'}));
  expect(open).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('kudium-sidebar-panel-selection')).toBe('builtin:recent-tabs');
  expect(browser.sidebarPanels).not.toHaveBeenCalledWith(expect.objectContaining({action:'activate'}));
});

test('a Recent tabs reveal replaces Autofill in the retained shared host', () => {
  const recentTabs = {read:()=>[],subscribe:()=>()=>{},getSnapshot:()=>0,onSelect:()=>{}};
  const view = render(<SidebarPanels state={{panels:[],openRequest:0}} active onClose={() => {}} renderAutofill={content} recentTabs={recentTabs} autofillRequest={1} />);
  expect(screen.getByLabelText('Built-in Autofill')).toBeVisible();
  view.rerender(<SidebarPanels state={{panels:[],openRequest:0}} active onClose={() => {}} renderAutofill={content} recentTabs={recentTabs} autofillRequest={1} recentTabsRequest={1} />);
  expect(view.container.querySelector('.recent-tabs-panel')).toBeVisible();
  expect(screen.getByLabelText('Built-in Autofill')).not.toBeVisible();
  expect(localStorage.getItem('kudium-sidebar-panel-selection')).toBe('builtin:recent-tabs');
});

test.each([undefined, 0])('routes Devices to its owning window from either picker (request %s)', (deviceRequest) => {
  const reveal = jest.fn();
  render(<SidebarPanels active state={{ panels: [], openRequest: 0 }} onClose={() => {}} deviceRequest={deviceRequest} onOpenDevices={reveal}/>);
  fireEvent.click(screen.getByRole('button', {name:'Devices'}));
  expect(reveal).toHaveBeenCalledTimes(1);
  expect(browser.sidebarPanels).not.toHaveBeenCalled();
});

test('an automatic hook reveal leaves the user’s Autofill choice and editor intact',()=>{
  const initial={panels:[],openRequest:0};
  const view=render(<SidebarPanels state={initial} active onClose={()=>{}} renderAutofill={content}/>);
  fireEvent.click(screen.getByRole('button',{name:'Autofill'}));
  const input=screen.getByLabelText('Retained search');
  fireEvent.change(input,{target:{value:'Atlas'}});
  const hook={id:'output',title:'Output',kind:'hook' as const,sourceId:'next'};
  view.rerender(<SidebarPanels state={{panels:[hook],activeId:hook.id,openRequest:1,automaticHook:true}} active onClose={()=>{}} renderAutofill={content}/>);
  expect(input).toBeVisible();
  expect(input).toHaveValue('Atlas');
  expect(localStorage.getItem('kudium-sidebar-panel-selection')).toBe('autofill');
  view.rerender(<SidebarPanels state={{panels:[hook],activeId:hook.id,openRequest:2}} active onClose={()=>{}} renderAutofill={content}/>);
  expect(input).not.toBeVisible();
});

test('remounting the host ignores old reveal counters in favor of the last picker choice', () => {
  localStorage.setItem('kudium-sidebar-panel-selection', 'autofill');
  render(
    <SidebarPanels
      active
      state={{ panels: [], openRequest: 0 }}
      onClose={() => {}}
      renderAutofill={content}
      recentTabs={{ read: () => [], subscribe: () => () => {}, getSnapshot: () => 0, onSelect: () => {} }}
      autofillRequest={1}
      recentTabsRequest={2}
    />,
  );
  expect(screen.getByLabelText('Built-in Autofill')).toBeVisible();
  expect(localStorage.getItem('kudium-sidebar-panel-selection')).toBe('autofill');
});

test('Devices retains its session across picker and Chat switches until the host closes', () => {
  const panels = (active: boolean, retained = true) => (
    <SidebarPanels
      state={{ panels: [], openRequest: 0 }}
      active={active}
      retained={retained}
      deviceRequest={0}
      onClose={() => {}}
      renderAutofill={content}
    />
  );
  const view = render(panels(true));
  expect(screen.queryByLabelText('Device session')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Devices' }));
  const session = screen.getByLabelText('Device session');
  fireEvent.click(screen.getByRole('button', { name: 'Autofill' }));
  expect(session).toBeDisabled();
  expect(session).not.toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Devices' }));
  expect(session).toBeVisible();
  view.rerender(panels(false));
  expect(session).toBeDisabled();
  view.rerender(panels(true));
  expect(screen.getByLabelText('Device session')).toBe(session);
  expect(session).toBeEnabled();
  view.rerender(panels(false, false));
  expect(session).not.toBeInTheDocument();
});

test('single-panel tabs retain built-ins, distinguish closing from unpinning and close native views by id', () => {
  HTMLElement.prototype.scrollIntoView = jest.fn();
  sessionStorage.clear();
  const extension = { id: 'extension-one', key: 'extension-stable', title: 'Planner', kind: 'extension' as const };
  const native = nativeSidebarPage(extension);
  localStorage.setItem('kudium-sidebar-layout', JSON.stringify({
    pages: ['developer', native, 'panels'], activePage:'panels', layoutMode:'single',
  }));
  localStorage.setItem('kudium-sidebar-panel-pins', '["page:developer","autofill","devices"]');
  const state = { panels:[extension], openedPanels:[{id:extension.id}], openRequest:0 };
  const reveal = jest.fn();
  function Fixture() {
    const sidebar = useSidebarPages(false, 'assistant');
    const active = sidebar.visiblePages[0];
    const tabs = useSidebarPageTabs({
      enabled:true, pages:sidebar.pages, active, state, devices:true, recent:true, onOpenDevices:reveal,
      open:sidebar.openPage, close:sidebar.closePage,
    });
    return <>
      {tabs.tabs}
      <SidebarPanels state={state} active={active==='panels'} retained={sidebar.pages.includes('panels')}
        onClose={()=>sidebar.closePage('panels')} sharedTabs deviceRequest={0}
        requestedPanel={tabs.requestedPanel} onPanelSelection={tabs.onPanelSelection}
        renderAutofill={content} recentTabs={{read:()=>[],subscribe:()=>()=>{},getSnapshot:()=>0,onSelect:()=>{}}} />
    </>;
  }
  render(<Fixture />);
  const strip = within(screen.getByRole('navigation',{name:'Panel tabs'}));
  const tab = (name:string) => strip.getByRole('button',{name});
  fireEvent.click(tab('Devices'));
  expect(reveal).toHaveBeenCalledTimes(1);
  expect(tab('Recent tabs')).toHaveAttribute('aria-current','page');
  fireEvent.click(tab('Autofill'));
  const search = screen.getByLabelText('Retained search');
  fireEvent.change(search,{target:{value:'Atlas'}});
  fireEvent.click(tab('Developer'));
  fireEvent.click(tab('Close Recent tabs'));
  expect(tab('Developer')).toHaveAttribute('aria-current','page');
  fireEvent.click(tab('Autofill'));
  expect(search).toHaveValue('Atlas');
  expect(screen.getByLabelText('Retained search')).toBe(search);
  fireEvent.click(tab('Close Developer'));
  expect(tab('Unpin Developer')).toBeInTheDocument();
  fireEvent.click(tab('Developer'));
  expect(tab('Developer')).toHaveAttribute('aria-current','page');
  fireEvent.click(tab('Planner'));
  expect(tab('Planner')).toHaveAttribute('aria-current','page');
  fireEvent.click(tab('Close Planner'));
  expect(browser.sidebarPanels).toHaveBeenCalledWith({action:'close',id:extension.id});
  expect(strip.queryByText('Planner')).toBeNull();
  sessionStorage.clear();
});
