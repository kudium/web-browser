import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { AIWorkingTabsBadge } from '../components/UI/AIWorkingTabsBadge';

it('replaces working animations with a reply-needed indicator while waiting', () => {
  const { container, rerender } = render(
    <AIWorkingTabsBadge
      tabs={[{ id: 'one', name: 'Atlas' }]}
      activeTabId="one"
      onSelect={() => {}}
    />,
  );
  expect(container.querySelector('.loading-spinner')).not.toBeNull();
  rerender(
    <AIWorkingTabsBadge
      tabs={[{ id: 'one', name: 'Atlas' }]}
      activeTabId="one"
      waitingForReply
      onSelect={() => {}}
    />,
  );
  expect(
    screen.getByRole('button', { name: 'AI needs your reply' }),
  ).toBeTruthy();
  expect(container.querySelector('.loading-spinner')).toBeNull();
  expect(container.querySelector('[data-working=true]')).toBeNull();
});

it('still shows the question attention indicator before any tab was used', () => {
  render(<AIWorkingTabsBadge tabs={[]} waitingForReply onSelect={() => {}} />);
  expect(
    screen.getByRole('button', { name: 'AI needs your reply' }),
  ).toBeTruthy();
});

it('opens Chat activity on hover and keeps it available while choosing a page', () => {
  jest.useFakeTimers();
  const select = jest.fn();
  const chat = jest.fn();
  render(
    <Theme>
      <AIWorkingTabsBadge
        tabs={[
          { id: 'one', name: 'Atlas', agentName: 'Agent One', active: true },
          { id: 'two', name: 'Studio', agentName: 'Agent Two', active: true },
        ]}
        onSelect={select}
      >
        <button type="button" onClick={chat}>
          Chat
        </button>
      </AIWorkingTabsBadge>
    </Theme>,
  );
  const trigger = screen.getByRole('button', { name: 'Chat' });
  fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
  act(() => {
    jest.advanceTimersByTime(180);
  });
  expect(screen.getByText('Agent One')).toBeTruthy();
  expect(screen.getByText('Agent Two')).toBeTruthy();
  fireEvent.pointerLeave(trigger);
  fireEvent.pointerEnter(screen.getByLabelText('Active AI tabs'));
  act(() => {
    jest.advanceTimersByTime(200);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Open Studio' }));
  expect(select).toHaveBeenCalledWith('two');
  expect(chat).not.toHaveBeenCalled();
  fireEvent.click(trigger);
  expect(chat).toHaveBeenCalledTimes(1);
  jest.useRealTimers();
});

it('allows keyboard users to open activity while keeping Chat click behavior', () => {
  render(
    <Theme>
      <AIWorkingTabsBadge
        tabs={[{ id: 'one', name: 'Atlas' }]}
        onSelect={() => {}}
      >
        <button type="button">Chat</button>
      </AIWorkingTabsBadge>
    </Theme>,
  );
  fireEvent.keyDown(screen.getByRole('button', { name: 'Chat' }), {
    key: 'ArrowDown',
  });
  expect(screen.getByRole('button', { name: 'Open Atlas' })).toBeTruthy();
});

it('stops the displayed controller without opening its tab or closing the popover', async () => {
  let finish!: () => void;
  const stop = jest.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const select = jest.fn();
  const tab = {
    id: 'one',
    name: 'Atlas',
    agentName: 'External Agent',
    agentIds: ['external-one'],
    active: true,
  };
  render(
    <Theme>
      <AIWorkingTabsBadge tabs={[tab]} onSelect={select} onStop={stop} />
    </Theme>,
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'View active AI tabs (1)' }),
  );
  const button = screen.getByRole('button', {
    name: 'Stop AI on Atlas',
  }) as HTMLButtonElement;
  expect(button.title).toContain('External Agent');
  fireEvent.click(button);
  expect(stop).toHaveBeenCalledWith(tab);
  expect(button.disabled).toBe(true);
  expect(select).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Open Atlas' })).toBeTruthy();
  finish();
  await waitFor(() => expect(button.disabled).toBe(false));
});
