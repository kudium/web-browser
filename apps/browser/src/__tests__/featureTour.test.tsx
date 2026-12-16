import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FeatureTour } from '../components/UI/FeatureTour';
import { browser } from '../browser/client';

jest.mock('../browser/client', () => ({ browser: { preferences: jest.fn() } }));
let bounds: jest.SpyInstance;
const clicked = jest.fn();
beforeEach(() => {
  clicked.mockReset();
  (browser.preferences as jest.Mock).mockResolvedValue({ shortcuts: { 'space-search': ['Mod+KeyU'] } });
  window.matchMedia = jest.fn(() => ({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() })) as any;
  bounds = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: Element) {
    const size = this.closest('[data-hidden-target]') ? 0 : 30;
    return { x: 10, y: 10, left: 10, top: 10, right: 10 + size, bottom: 10 + size, width: size, height: size, toJSON() {} } as DOMRect;
  });
});
afterEach(() => bounds.mockRestore());
const page = (props: { onClose: () => void; onShowAll: () => void }, targets = true) => <>
  {targets && <>
    <button type="button" className="space-title-menu" onClick={clicked}>Personal</button>
    <button type="button" className="space-search-trigger" onClick={clicked}>Search</button>
    <nav className="favorites-grid" data-hidden-target>Favorites</nav>
    <button type="button" aria-label="Browser options" onClick={clicked}>…</button>
  </>}
  <FeatureTour {...props} />
</>;
const next = (name: string) => act(async () => { fireEvent.click(await screen.findByRole('button', { name })); });

test('points only at visible controls, shows saved shortcuts and changes nothing', async () => {
  const close = jest.fn(), all = jest.fn();
  render(page({ onClose: close, onShowAll: all }));
  expect(await screen.findByText('Spaces')).toBeInTheDocument();
  expect(screen.getByText('1 of 3')).toBeInTheDocument();
  await next('Next');
  expect(await screen.findByText('Find any open tab')).toBeInTheDocument();
  expect(document.querySelector('kbd')).toHaveTextContent('U');
  await next('Next');
  expect(await screen.findByText('There’s more to find')).toBeInTheDocument();
  await next('Done');
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  expect(all).not.toHaveBeenCalled(); expect(clicked).not.toHaveBeenCalled();
  expect(document.querySelector('.driver-popover')).toBeNull();
});
test('the last step opens the full guide, and Escape or a browser shortcut ends the tour', async () => {
  const close = jest.fn(), all = jest.fn();
  const first = render(page({ onClose: close, onShowAll: all }));
  await screen.findByText('Spaces'); await next('Next'); await next('Next'); await next('All features');
  await waitFor(() => expect(all).toHaveBeenCalledTimes(1));
  expect(close).not.toHaveBeenCalled(); first.unmount();
  const second = render(page({ onClose: close, onShowAll: all }));
  await screen.findByText('Spaces');
  fireEvent.keyDown(window, { key: 't', metaKey: true });
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1)); second.unmount();
  render(page({ onClose: close, onShowAll: all }));
  await screen.findByText('Spaces');
  fireEvent.keyUp(window, { key: 'Escape' }); fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(close).toHaveBeenCalledTimes(2));
});
test('opens the guide when nothing can be pointed at, and cleans up when closed early', async () => {
  const close = jest.fn(), all = jest.fn();
  const empty = render(page({ onClose: close, onShowAll: all }, false));
  await waitFor(() => expect(all).toHaveBeenCalledTimes(1)); empty.unmount();
  const view = render(page({ onClose: close, onShowAll: all }));
  await screen.findByText('Spaces'); view.unmount();
  expect(document.querySelector('.driver-popover')).toBeNull(); expect(close).not.toHaveBeenCalled();
});
