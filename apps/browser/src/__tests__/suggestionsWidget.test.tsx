import '@testing-library/jest-dom';
import { render,screen,fireEvent,waitFor,act } from '@testing-library/react';
import { browser } from '../browser/client';
import { SuggestionsWidget } from '../components/UI/SuggestionsWidget';
jest.mock('../browser/client',()=>({browser:{nativeMenu:jest.fn()}}));
test('has no collapse button and builds Hide Suggestions only on context-menu request',async()=>{
  const hide=jest.fn();
  jest.mocked(browser.nativeMenu).mockClear().mockResolvedValue('0');
  const view=render(<SuggestionsWidget expanded onHide={hide}><span>Task</span></SuggestionsWidget>);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(browser.nativeMenu).not.toHaveBeenCalled();
  fireEvent.contextMenu(screen.getByText('Task'));
  await waitFor(()=>expect(hide).toHaveBeenCalledTimes(1));
  expect(browser.nativeMenu).toHaveBeenCalledWith([{id:'0',label:'Hide Suggestions',enabled:true}]);
  view.rerender(<SuggestionsWidget expanded={false} onHide={hide}>Task</SuggestionsWidget>);
  await waitFor(()=>expect(screen.queryByText('Task')).not.toBeInTheDocument());
});
test('quickly showing the widget again cancels pending cleanup',async()=>{
  jest.useFakeTimers();
  const view=render(<SuggestionsWidget expanded onHide={()=>{}}>Task</SuggestionsWidget>);
  try {
    view.rerender(<SuggestionsWidget expanded={false} onHide={()=>{}}>Task</SuggestionsWidget>);
    view.rerender(<SuggestionsWidget expanded onHide={()=>{}}>Task</SuggestionsWidget>);
    await act(async()=>{jest.advanceTimersByTime(250);});
    expect(screen.getByText('Task')).toBeInTheDocument();
  }finally{view.unmount();jest.useRealTimers();}
});
test('aurora runs only for reminders, ends cleanly and respects reduced motion', () => {
  let reduced = false;
  const original = window.matchMedia;
  window.matchMedia = query => ({...original(query), matches:reduced});
  const view = render(<SuggestionsWidget expanded onHide={()=>{}}>Task</SuggestionsWidget>);
  const remind = () => screen.getByText('Task').dispatchEvent(new Event('kudiumbrowser-suggestion-attention',{bubbles:true}));
  expect(view.container.querySelector('.suggestions-aurora')).toBeNull();
  act(()=>remind());
  const glow=view.container.querySelector('.suggestions-aurora')!;
  expect(glow).toHaveAttribute('aria-hidden','true');
  fireEvent.animationEnd(glow); expect(view.container.querySelector('.suggestions-aurora')).toBeNull();
  reduced=true; act(()=>remind()); expect(view.container.querySelector('.suggestions-aurora')).toBeNull();
  view.unmount();
  window.matchMedia = original;
});
