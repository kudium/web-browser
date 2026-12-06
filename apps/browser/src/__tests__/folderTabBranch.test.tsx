import { render, screen, fireEvent } from '@testing-library/react';
import FolderTabBranch from '../components/UI/FolderTabBranch';
import { tabBranches, folderTabBranches } from '../browser/tabBranches';
import { newPageTab } from '../utils/tabMetadata';
import { insertTabAfter } from '../utils/tabNeighbors';
it('collapses temporary child links while keeping the original tab visible', () => {
  const branch = tabBranches(['source','child'].map((id,index)=>({id, openerTabId:index?'source':undefined, sessionId:'group', name:id, url:'https://example.com', icon:''})))[0];
  render(<FolderTabBranch branch={branch} renderTab={node=><span>{node.tab.name}</span>} />);
  expect(screen.getByText('child')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Collapse links from source'}));
  expect(screen.queryByText('child')).toBeNull();
  expect(screen.getByText('source')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Expand links from source'}));
  expect(screen.getByText('child')).toBeTruthy();
});

it('keeps the collapsed tint only while the root or a hidden descendant is active', () => {
  const branch = tabBranches(['root', 'child', 'deep'].map((id, index) => ({
    id, openerTabId: index ? ['root', 'child'][index - 1] : undefined,
    sessionId: 'group', name: id, url: 'https://example.com', icon: '',
    tabLinksCollapsed: id === 'root',
  })))[0];
  const view = (activeTabId?: string) => <FolderTabBranch branch={branch}
    activeTabId={activeTabId} renderTab={node => <span>{node.tab.name}</span>} />;
  const { container, rerender } = render(view('outside'));
  const untinted = () => container.querySelector('.folder-tab-branch[data-collapsed=true]:not([data-active=true])');
  expect(untinted()).toBeTruthy();
  for (const id of ['root', 'child', 'deep']) {
    rerender(view(id));
    expect(untinted()).toBeNull();
    expect(screen.queryByText('child')).toBeNull();
  }
  rerender(view());
  expect(untinted()).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Expand links from root' }));
  expect(untinted()).toBeNull();
  expect(screen.getByText('child')).toBeTruthy();
});

it('renders multiple children at one level and switches to a flat list when nesting is disabled', () => {
  const tabs = ['source', 'child', 'deep'].map((id, index) => ({
    id, openerTabId: index ? ['source', 'child'][index - 1] : undefined,
    sessionId: 'group', name: id, url: 'https://example.com', icon: '',
  }));
  const renderBranches = (enabled: boolean) => <>{folderTabBranches(tabs, enabled).map(branch =>
    <FolderTabBranch key={branch.tab.id} branch={branch} renderTab={node => <span>{node.tab.name}</span>} />,
  )}</>;
  const { container, rerender } = render(renderBranches(true));
  expect(container.querySelectorAll('.folder-tab-branch-children')).toHaveLength(1);
  expect(container.querySelector('.folder-tab-branch-children')!.textContent).toBe('childdeep');
  expect(screen.getByText('child').closest('.folder-tab-branch-children')).toBe(screen.getByText('deep').closest('.folder-tab-branch-children'));
  rerender(renderBranches(false));
  expect(container.querySelectorAll('.folder-tab-branch-children')).toHaveLength(0);
  expect(screen.getByText('source')).toBeTruthy();
  expect(screen.getByText('child')).toBeTruthy();
  expect(screen.getByText('deep')).toBeTruthy();
});

it('uses a normalized parent website accent and respects persisted collapse state', () => {
  const branch = folderTabBranches([
    { id: 'root', name: 'Root', url: 'https://example.com', icon: '', sessionId: 'group', tabLinksCollapsed: true },
    { id: 'child', name: 'Child', url: 'https://example.com/child', icon: '', sessionId: 'group', parentTabId: 'root' },
  ])[0];
  const change = jest.fn();
  const { container, rerender } = render(<FolderTabBranch branch={branch} color="#3178c6" onCollapsedChange={change} renderTab={node => <span>{node.tab.name}</span>} />);
  expect((container.firstElementChild as HTMLElement).style.getPropertyValue('--website-color')).toBe('#3178c6');
  expect(screen.queryByText('Child')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Expand links from Root' }));
  expect(change).toHaveBeenCalledWith('root', false);
  rerender(<FolderTabBranch branch={{ ...branch, tab: { ...branch.tab, tabLinksCollapsed: false } }} color="url(javascript:bad)" onCollapsedChange={change} renderTab={node => <span>{node.tab.name}</span>} />);
  expect(screen.getByText('Child')).toBeTruthy();
  expect((container.firstElementChild as HTMLElement).style.getPropertyValue('--website-color')).toBe('');
});

it('adds a child from the parent control and reveals a collapsed branch', () => {
  const parent = { id: 'root', name: 'Root', url: 'https://example.com', icon: '', sessionId: 'group', sessionProfileId: 'profile', spaceId: 'work', tabLinksCollapsed: true };
  let tabs = [parent, { ...parent, id: 'child', name: 'Child', parentTabId: parent.id }];
  const add = jest.fn((id: string) => {
    const child = { ...newPageTab(parent, 'about:blank', 'new'), parentTabId: id };
    tabs = insertTabAfter(tabs, id, child) as typeof tabs;
  });
  const { rerender } = render(<FolderTabBranch branch={folderTabBranches(tabs)[0]} onAddTab={add} renderTab={node => <span>{node.tab.name}</span>} />);
  expect(screen.queryByText('Child')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Add nested tab to Root' }));
  expect(add).toHaveBeenCalledWith('root');
  expect(screen.getByText('Child')).toBeTruthy();
  expect(tabs[1]).toMatchObject({ id: 'new', parentTabId: 'root', sessionId: 'group', sessionProfileId: 'profile', spaceId: 'work', name: 'New tab', url: 'about:blank' });
  const restored = JSON.parse(JSON.stringify(tabs));
  rerender(<FolderTabBranch branch={folderTabBranches(restored)[0]} onAddTab={add} renderTab={node => <span>{node.tab.name}</span>} />);
  expect(screen.getByText('New tab')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /Add nested tab/ })).toHaveLength(1);
});
