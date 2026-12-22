import { fireEvent, render } from '@testing-library/react';
import { TabIcon } from '../components/UI/TabIcon';

const tab = { icon: 'data:image/png;base64,AAAA', name: 'Studio' };

it('retains favicons, observes only moving rings and releases the shared listener', () => {
  const original = Object.getOwnPropertyDescriptor(
    window,
    'IntersectionObserver',
  );
  const observe = jest.fn();
  const unobserve = jest.fn();
  const disconnect = jest.fn();
  const mock = jest.fn((_callback: IntersectionObserverCallback) => ({
    observe,
    unobserve,
    disconnect,
  }));
  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    value: mock,
  });
  const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  try {
    const pair = (state?: 'ai' | 'loading' | 'attention') => (
      <>
        <TabIcon tab={tab} activity={state} />
        <TabIcon tab={{ ...tab, customIconEmoji: '🌿' }} activity={state} />
      </>
    );
    const { container, rerender, unmount } = render(pair());
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(mock).not.toHaveBeenCalled();
    rerender(pair('loading'));
    expect(mock).toHaveBeenCalledTimes(1);
    expect(observe).toHaveBeenCalledTimes(2);
    const target = observe.mock.calls[0][0] as Element;
    const visibility = (ratio: number) =>
      mock.mock.calls[0][0](
        [
          {
            target,
            isIntersecting: ratio > 0,
            intersectionRatio: ratio,
          } as IntersectionObserverEntry,
        ],
        mock.mock.results[0].value,
      );
    visibility(1);
    expect(container.querySelectorAll('[data-moving]')).toHaveLength(1);
    rerender(pair('ai'));
    expect(target.getAttribute('data-activity')).toBe('ai');
    expect(observe).toHaveBeenCalledTimes(2);
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(target.hasAttribute('data-moving')).toBe(false);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(target.hasAttribute('data-moving')).toBe(true);
    visibility(0);
    expect(target.hasAttribute('data-moving')).toBe(false);
    rerender(pair('attention'));
    expect(unobserve).toHaveBeenCalledTimes(2);
    expect(disconnect).toHaveBeenCalledTimes(1);
    visibility(1);
    expect(container.querySelectorAll('[data-moving]')).toHaveLength(0);
    rerender(pair());
    expect(container.querySelector('img')).toBe(img);
    expect(container.querySelector('.tab-activity-ring')).toBeNull();
    unmount();
  } finally {
    hidden.mockRestore();
    if (original)
      Object.defineProperty(window, 'IntersectionObserver', original);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
  }
});

it('clears the status immediately and ignores a stale fade when work resumes', () => {
  const view = render(<TabIcon tab={tab} activity="ai" />);
  const ring = view.getByRole('img', { name: 'AI active on this tab' });
  const finish = () =>
    fireEvent(
      ring,
      Object.assign(new Event('animationend', { bubbles: true }), {
        animationName: 'tab-ring-leave',
      }),
    );
  view.rerender(<TabIcon tab={tab} />);
  expect(ring.getAttribute('aria-hidden')).toBe('true');
  view.rerender(<TabIcon tab={tab} activity="ai" />);
  finish();
  expect(view.getByRole('img', { name: 'AI active on this tab' })).toBe(ring);
  view.rerender(<TabIcon tab={tab} />);
  finish();
  expect(view.container.querySelector('.tab-activity-ring')).toBeNull();
});

it('shares 24 slots across AI and loading and promotes visible rings in order', () => {
  const original = Object.getOwnPropertyDescriptor(
    window,
    'IntersectionObserver',
  );
  let callback: IntersectionObserverCallback;
  const observer = {
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  };
  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    value: jest.fn((cb: IntersectionObserverCallback) => {
      callback = cb;
      return observer;
    }),
  });
  const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  try {
    const list = (skip = -1) =>
      Array.from({ length: 28 }, (_, n) =>
        n === skip ? null : (
          <TabIcon
            tab={tab}
            key={n}
            activity={n === 27 ? 'attention' : n % 2 ? 'ai' : 'loading'}
          />
        ),
      );
    const { container, rerender, unmount } = render(<>{list()}</>);
    const nodes = Array.from(container.querySelectorAll('.tab-activity-ring'));
    const visible = (targets: Element[], show = true) =>
      callback(
        targets.map(
          (target) =>
            ({
              target,
              isIntersecting: show,
              intersectionRatio: show ? 1 : 0,
            }) as IntersectionObserverEntry,
        ),
        observer as unknown as IntersectionObserver,
      );
    const moving = () =>
      Array.from(container.querySelectorAll('[data-moving]'));
    visible(nodes);
    expect(moving()).toEqual(nodes.slice(0, 24));
    expect(container.querySelectorAll('[data-visible]')).toHaveLength(27);
    visible([nodes[24]], false);
    visible([nodes[0]], false);
    expect(moving()).toEqual([...nodes.slice(1, 24), nodes[25]]);
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(moving()).toHaveLength(0);
    rerender(<>{list(1)}</>);
    visible([nodes[0], nodes[1]]);
    expect(moving()).toHaveLength(0);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(moving()).toEqual([...nodes.slice(2, 24), nodes[25], nodes[26]]);
    rerender(<>{list(2)}</>);
    expect(moving()).toHaveLength(24);
    expect(moving()).toContain(nodes[0]);
    unmount();
    expect(observer.disconnect).toHaveBeenCalledTimes(1);
  } finally {
    hidden.mockRestore();
    if (original)
      Object.defineProperty(window, 'IntersectionObserver', original);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
  }
});
