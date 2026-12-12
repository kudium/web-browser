/** @jest-environment node */
import { BrowserWindow } from 'electron';
import { animateDownload } from '../main/downloadAnimation';

jest.mock('electron', () => ({
  BrowserWindow: Object.assign(jest.fn(), { getAllWindows: jest.fn() }),
  screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(() => {
  jest.useRealTimers();
});

function fixture(target: unknown = { x: 30, y: 480, primary: '#5aaca8' }) {
  const page = {};
  const owner = {
    webContents: { executeJavaScript: jest.fn().mockResolvedValue(target) },
    contentView: { children: [{ webContents: page }] },
    isDestroyed: () => false,
    isFocused: () => true,
    getContentBounds: () => ({ x: 100, y: 100, width: 800, height: 600 }),
  };
  const overlay = {
    setIgnoreMouseEvents: jest.fn(),
    once: jest.fn(),
    loadURL: jest.fn().mockResolvedValue(undefined),
    isDestroyed: () => false,
  };
  jest.mocked(BrowserWindow.getAllWindows).mockReturnValue([owner] as never);
  jest.mocked(BrowserWindow).mockImplementation(() => overlay as never);
  return { page, owner, overlay };
}

it.each([
  [{ x: 200, y: 300 }, 'left:82px;top:182px'],
  [{ x: -900, y: -900 }, 'left:382px;top:282px'],
])(
  'uses the shared flight with an inside or outside pointer %j',
  async (pointer, position) => {
    const { page, overlay } = fixture();
    const running = animateDownload(page as never, pointer);
    await jest.advanceTimersByTimeAsync(100);
    await running;
    expect(overlay.setIgnoreMouseEvents).toHaveBeenCalledWith(true);
    const html = decodeURIComponent(overlay.loadURL.mock.calls[0][0]);
    expect(html).toContain(position);
    expect(html).toContain('id="flight"');
    expect(html).toContain('id="ripple"');
  },
);

it('respects reduced motion and does not focus a background window', async () => {
  const { page, owner } = fixture(null);
  const running = animateDownload(page as never);
  await jest.advanceTimersByTimeAsync(100);
  await running;
  expect(BrowserWindow).not.toHaveBeenCalled();
  owner.isFocused = () => false;
  await animateDownload(page as never);
  expect(owner.webContents.executeJavaScript).toHaveBeenCalledTimes(1);
});
