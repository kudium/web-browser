import { installDecorationOverlay } from '../utils/decorationOverlay';
let resize: () => void;
const box = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  left: x,
  top: y,
  right: x + width,
  bottom: y + height,
  width,
  height,
  toJSON: () => ({}),
});
function fixture() {
  document.body.innerHTML = `<div class="workspace"><aside class="workspace-sidebar" style="background-color:#243b38"><input id="search"/><div class="favorites-grid"><button>Favorite</button></div><div class="sidebar-apps"><button id="tab">Tab</button><input id="draft" value="Retain me"/></div><div class="sidebar-outgoing"><div class="sidebar-apps">Snapshot</div></div><footer>Footer</footer><div class="hook-decoration-stage"><div class="hook-decoration"></div></div><div class="decoration-cover"></div></aside></div>`;
  const area = document.querySelector<HTMLElement>('.workspace-sidebar')!,
    animal = document.querySelector<HTMLElement>('.hook-decoration')!,
    host = document.querySelector<HTMLElement>('.decoration-cover')!,
    list = document.querySelector<HTMLElement>('.sidebar-apps')!;
  area.getBoundingClientRect = () => box(0, 0, 300, 700);
  animal.getBoundingClientRect = () => box(160, 450, 128, 128);
  document.querySelector<HTMLElement>(
    '.hook-decoration-stage',
  )!.getBoundingClientRect = () => box(8, 160, 284, 440);
  list.getBoundingClientRect = () => box(8, 180, 284, 240);
  document.querySelector<HTMLElement>(
    '.favorites-grid',
  )!.getBoundingClientRect = () => box(8, 90, 284, 48);
  const update = jest.fn(),
    cleanup = installDecorationOverlay(
      animal,
      host,
      { idleMs: 1000, stepMs: 2000 },
      update,
    );
  const leave = () => area.dispatchEvent(new Event('pointerleave'));
  return { area, animal, host, list, update, cleanup, leave };
}
beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(document, 'hasFocus').mockReturnValue(false);
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    clearRect: () => {},
    fillRect: () => {},
    getImageData: () => ({ data: [0, 0, 0, 255] }),
  } as any);
  global.ResizeObserver = class {
    constructor(callback: () => void) {
      resize = callback;
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  document.body.innerHTML = '';
});
it('covers one small slice per interval, copying only generated background paint and leaving all content untouched', () => {
  const f = fixture(),
    html = f.list.outerHTML,
    tab = document.getElementById('tab');
  f.leave();
  jest.advanceTimersByTime(999);
  expect(f.host.children).toHaveLength(0);
  jest.advanceTimersByTime(1);
  expect(f.host.querySelectorAll('.decoration-cover-bite')).toHaveLength(1);
  expect(f.update).toHaveBeenLastCalledWith({
    attention: false,
    progress: 1 / 6,
    step: 1,
    concealing: true,
  });
  jest.advanceTimersByTime(1999);
  expect(f.host.querySelectorAll('.decoration-cover-bite')).toHaveLength(1);
  jest.advanceTimersByTime(1);
  expect(f.host.querySelectorAll('.decoration-cover-bite')).toHaveLength(2);
  expect(f.list.outerHTML).toBe(html);
  expect(document.getElementById('tab')).toBe(tab);
  expect(f.host.querySelector('button,input')).toBeNull();
  expect(f.host.textContent).toBe('');
  expect(
    f.host.querySelectorAll('.decoration-cover-bite')[0].getAttribute('style'),
  ).toContain('top: 372px');
  f.area.dispatchEvent(new Event('pointerenter'));
  expect(f.host.children).toHaveLength(0);
  expect(f.update).toHaveBeenLastCalledWith({
    attention: true,
    progress: 0,
    step: 0,
    concealing: false,
  });
  f.cleanup();
  expect(jest.getTimerCount()).toBe(0);
});
it('removes only overlay pixels on keyboard focus and retains drafts and hit boxes', () => {
  const f = fixture(),
    html = f.list.outerHTML;
  f.leave();
  jest.advanceTimersByTime(5000);
  (document.hasFocus as jest.Mock).mockReturnValue(true);
  document.getElementById('tab')!.focus();
  expect(f.host.children).toHaveLength(0);
  expect(f.list.outerHTML).toBe(html);
  expect((document.getElementById('draft') as HTMLInputElement).value).toBe(
    'Retain me',
  );
  f.leave();
  jest.advanceTimersByTime(10000);
  expect(f.host.children).toHaveLength(0);
  f.cleanup();
});
it('cancels covers on resize, drag, scroll and disposal, including pending bites', () => {
  const f = fixture();
  f.leave();
  jest.advanceTimersByTime(1000);
  resize();
  expect(f.host.children).toHaveLength(0);
  f.leave();
  jest.advanceTimersByTime(1000);
  window.dispatchEvent(new Event('dragstart'));
  expect(f.host.children).toHaveLength(0);
  f.leave();
  jest.advanceTimersByTime(3000);
  expect(f.host.children).toHaveLength(0);
  window.dispatchEvent(new Event('dragend'));
  f.leave();
  jest.advanceTimersByTime(1000);
  f.list.dispatchEvent(new Event('scroll'));
  expect(f.host.children).toHaveLength(0);
  f.leave();
  jest.advanceTimersByTime(1000);
  f.cleanup();
  expect(f.host.children).toHaveLength(0);
  const count = f.update.mock.calls.length;
  f.leave();
  jest.advanceTimersByTime(30000);
  expect(f.update).toHaveBeenCalledTimes(count);
  expect(jest.getTimerCount()).toBe(0);
});
it('keeps content visible when the character is clipped or a control would be covered', () => {
  const f = fixture();
  f.animal.getBoundingClientRect = () => box(160, 520, 128, 128);
  f.leave();
  jest.advanceTimersByTime(1000);
  expect(f.host.children).toHaveLength(0);
  f.animal.getBoundingClientRect = () => box(160, 450, 128, 128);
  document.getElementById('tab')!.getBoundingClientRect = () =>
    box(160, 450, 50, 20);
  f.leave();
  jest.advanceTimersByTime(1000);
  expect(f.host.children).toHaveLength(0);
  f.cleanup();
});
it('falls back without a cover when background paint needs unsupported reconstruction', () => {
  const f = fixture();
  f.area.style.filter = 'blur(4px)';
  f.leave();
  jest.advanceTimersByTime(1000);
  expect(f.host.children).toHaveLength(0);
  expect(f.update).toHaveBeenLastCalledWith({
    attention: false,
    progress: 0,
    step: 0,
    concealing: false,
  });
  f.cleanup();
});

it('drops its cover when retained content changes, without modifying that content', async () => {
  const f = fixture();
  f.leave();
  jest.advanceTimersByTime(1000);
  expect(f.host.querySelector('.decoration-cover-bite')).not.toBeNull();
  document.getElementById('tab')!.textContent = 'Updated by the application';
  await Promise.resolve();
  expect(f.host.children).toHaveLength(0);
  expect(document.getElementById('tab')!.textContent).toBe(
    'Updated by the application',
  );
  expect(f.list.style.opacity).toBe('');
  f.cleanup();
});
it('does not cover content with reduced motion or without hover', () => {
  for (const selected of [
    '(prefers-reduced-motion: reduce)',
    '(hover: none)',
  ]) {
    const media = jest
      .spyOn(window, 'matchMedia')
      .mockImplementation(
        (query) =>
          ({
            matches: query === selected,
            addEventListener: () => {},
            removeEventListener: () => {},
          }) as unknown as MediaQueryList,
      );
    const f = fixture();
    f.leave();
    jest.advanceTimersByTime(20000);
    expect(f.host.children).toHaveLength(0);
    f.cleanup();
    media.mockRestore();
  }
});
