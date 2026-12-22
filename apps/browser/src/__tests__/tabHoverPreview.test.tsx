import { act, fireEvent, render, screen } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import {
  TabHoverPreview,
  TAB_HOVER_PREVIEW_DELAY,
} from '../components/UI/TabHoverPreview';
import { tabThumbnailIdentity } from '../browser/tabThumbnails';

const tab = {
  id: 'a',
  name: 'Example',
  url: 'https://example.test',
  sessionId: 'profile',
  icon: '',
};
const thumbnail = {
  id: tab.id,
  identity: tabThumbnailIdentity(tab.sessionId, tab.url),
  image: 'data:image/jpeg;base64,ZmFrZQ==',
};
function Fixture({
  enabled = true,
  blocked = false,
  allowed = true,
  scope = 'one',
  available = true,
  agent = '',
} = {}) {
  return (
    <Theme>
      <div className="workspace">
        <div className="horizontal-tabs">
          <button data-tab-hover-id="a">Horizontal</button>
        </div>
        <button data-tab-hover-id="a">Vertical</button>
        <div className="favorites-grid"><button data-tab-hover-id="a">Favorite</button></div>
        <div className="favorites-space-layout" data-layout="list"><div className="favorites-grid"><button data-tab-hover-id="a">List favorite</button></div></div>
        <TabHoverPreview
          enabled={enabled}
          blocked={blocked}
          scope={scope}
          tabs={available ? [tab] : []}
          states={{}}
          thumbnails={{ a: thumbnail }}
          isAllowed={() => allowed}
          aiLabelFor={() => agent || undefined}
        />
      </div>
    </Theme>
  );
}
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
const wait = () => act(() => jest.advanceTimersByTime(TAB_HOVER_PREVIEW_DELAY));

test('a single delayed preview serves horizontal and vertical anchors using cached frames', () => {
  const view = render(<Fixture />);
  fireEvent.pointerOver(screen.getByText('Horizontal'));
  act(() => jest.advanceTimersByTime(TAB_HOVER_PREVIEW_DELAY - 1));
  expect(document.querySelector('.tab-hover-preview')).toBeNull();
  act(() => jest.advanceTimersByTime(1));
  expect(
    document
      .querySelector('.tab-hover-preview [data-captured="true"] img')
      ?.getAttribute('src'),
  ).toBe(thumbnail.image);
  fireEvent.pointerOut(screen.getByText('Horizontal'));
  fireEvent.pointerOver(screen.getByText('Vertical'));
  wait();
  expect(document.querySelectorAll('.tab-hover-preview')).toHaveLength(1);
  expect(
    document.querySelector('.tab-hover-preview')?.getAttribute('data-side'),
  ).toBe('right');
  fireEvent.pointerOut(screen.getByText('Vertical'));
  fireEvent.pointerOver(screen.getByText('Favorite'));
  wait();
  // Icon tiles preview beside the sidebar so neighbouring favorites stay clickable.
  expect(document.querySelector('.tab-hover-preview')?.getAttribute('data-side')).toBe('right');
  fireEvent.pointerOut(screen.getByText('Favorite'));
  fireEvent.pointerOver(screen.getByText('List favorite'));
  wait();
  expect(document.querySelector('.tab-hover-preview')?.getAttribute('data-side')).toBe('right');
  view.rerender(<Fixture enabled={false} />);
  expect(document.querySelector('.tab-hover-preview')).toBeNull();
});

test('leaving, scrolling and changing scope cancel pending hover work', () => {
  const view = render(<Fixture />);
  fireEvent.pointerOver(screen.getByText('Horizontal'));
  fireEvent.pointerOut(screen.getByText('Horizontal'));
  wait();
  expect(document.querySelector('.tab-hover-preview')).toBeNull();
  fireEvent.pointerOver(screen.getByText('Horizontal'));
  view.rerender(<Fixture scope="two" />);
  wait();
  expect(document.querySelector('.tab-hover-preview')).toBeNull();
  fireEvent.pointerOver(screen.getByText('Vertical'));
  wait();
  fireEvent.scroll(document);
  expect(document.querySelector('.tab-hover-preview')).toBeNull();
});

test('blocked, removed and locked tabs never reveal previews; disabling clears a pending timer', () => {
  const view = render(<Fixture blocked />);
  fireEvent.pointerOver(screen.getByText('Horizontal'));
  wait();
  expect(document.querySelector('.tab-hover-preview')).toBeNull();
  view.rerender(<Fixture allowed={false} />);
  fireEvent.pointerOver(screen.getByText('Horizontal'));
  wait();
  expect(document.querySelector('.tab-hover-preview')).toBeNull();
  view.rerender(<Fixture />);
  fireEvent.pointerOver(screen.getByText('Horizontal'));
  view.rerender(<Fixture available={false} />);
  wait();
  expect(document.querySelector('.tab-hover-preview')).toBeNull();
  view.rerender(<Fixture />);
  fireEvent.pointerOver(screen.getByText('Vertical'));
  view.rerender(<Fixture enabled={false} />);
  wait();
  expect(document.querySelector('.tab-hover-preview')).toBeNull();
});

test('an open preview follows the active agents and hides on lock', () => {
  const view = render(<Fixture agent="AI working: Atlas, Nova" />);
  fireEvent.pointerOver(screen.getByText('Horizontal'));
  wait();
  expect(screen.getByText('AI working: Atlas, Nova')).toBeTruthy();
  view.rerender(<Fixture agent="AI working: Atlas" />);
  expect(screen.queryByText(/Nova/)).toBeNull();
  expect(screen.getByText('AI working: Atlas')).toBeTruthy();
  view.rerender(<Fixture />);
  expect(screen.queryByText(/AI working/)).toBeNull();
  view.rerender(<Fixture agent="AI working: Atlas" allowed={false} />);
  expect(document.querySelector('.tab-hover-preview')).toBeNull();
});
