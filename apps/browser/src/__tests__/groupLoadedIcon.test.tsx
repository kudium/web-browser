import { render, screen } from '@testing-library/react';
import { GroupIcon } from '../components/UI/GroupIcon';

jest.mock('../components/UI/AppIcon/AppIcon', () => ({
  AppIcon: ({ icon }: any) => <span data-testid="icon">{icon}</span>,
}));
it('uses the loaded tab icon even when imported group settings retain their original snapshot', () => {
  const imported = {
    id: 'one',
    sessionId: 'group',
    name: 'Example',
    url: 'https://example.com',
    icon: '',
  };
  render(
    <GroupIcon
      item={imported}
      tabs={[{ ...imported, icon: 'loaded-favicon' }]}
    />
  );
  expect(screen.getByTestId('icon').textContent).toBe('loaded-favicon');
});


it('shows compact folder groups as bounded icon stacks while preserving their custom identity and full-width folder icon', () => {
  const item={id:'one',sessionId:'group',sessionName:'Work',name:'Docs',url:'https://example.com',icon:'docs',groupDisplay:'folder' as const};
  const tabs=[item,{...item,id:'two',icon:'inbox'}, {...item,id:'three',icon:'calendar'}, {...item,id:'four',icon:'fourth'}];
  const view=render(<GroupIcon item={item} tabs={tabs} compact expanded />);
  const stack=view.container.querySelector('.compact-group-stack.group-icons');
  expect(stack).not.toBeNull();expect(stack?.children).toHaveLength(4);
  view.rerender(<GroupIcon item={{...item,sessionIconEmoji:'💼'}} tabs={tabs} compact />);
  expect(view.container.querySelector('.compact-group-stack')?.textContent).toBe('💼');
  view.rerender(<GroupIcon item={item} tabs={tabs} expanded />);
  expect(view.container.querySelector('.compact-group-stack')).toBeNull();
  expect(view.container.querySelector('svg')).not.toBeNull();
});

it('uses up to four distinct sidebar icons and respects a custom group icon', () => {
  const item = { id: 'one', sessionId: 'work', name: 'Docs', url: 'https://example.com', icon: 'docs', groupDisplay: 'stack' as const };
  const tabs = ['docs', 'docs', 'mail', 'chat', 'calendar', 'code'].map((icon, index) => ({
    ...item, id: String(index), icon,
  }));
  const view = render(<GroupIcon item={item} tabs={tabs} />);
  expect(view.container.querySelector('.group-icons')?.textContent).toBe('docsmailchatcalendar');
  view.rerender(<GroupIcon item={item} tabs={tabs} sidebarStack />);
  expect(view.container.querySelector('.sidebar-stack')?.textContent).toBe('docsmailchatcalendar');
  view.rerender(<GroupIcon item={item} tabs={tabs} sidebarStack compact />);
  expect(view.container.querySelector('.sidebar-stack')?.children).toHaveLength(4);
  view.rerender(<GroupIcon item={{ ...item, sessionIconEmoji: '📚' }} tabs={tabs} sidebarStack compact />);
  expect(view.container.querySelector('.sidebar-stack')).toBeNull();
  expect(view.container.textContent).toBe('📚');
});

it('respects favorite folder icons in lists while tiles retain their page icons', () => {
  const item = { id: 'one', sessionId: 'group', name: 'Docs', url: 'https://example.com',
    icon: 'docs', favorite: true, groupDisplay: 'folder' as const };
  const tabs = [item, { ...item, id: 'two', icon: 'inbox' }];
  const view = render(<GroupIcon item={item} tabs={tabs} compact />);
  expect(view.container.querySelector('.group-icons')?.textContent).toBe('docsinbox');
  view.rerender(<GroupIcon item={item} tabs={tabs} compact={false} />);
  expect(view.container.querySelector('.group-icon-slot > svg')).not.toBeNull();
  view.rerender(<GroupIcon item={{ ...item, groupDisplay: 'stack' }} tabs={tabs} compact={false} />);
  expect(view.container.querySelector('.group-icons')?.textContent).toBe('docsinbox');
  view.rerender(<GroupIcon item={{ ...item, sessionIconEmoji: '📚' }} tabs={tabs} compact={false} />);
  expect(view.container.textContent).toBe('📚');
});
