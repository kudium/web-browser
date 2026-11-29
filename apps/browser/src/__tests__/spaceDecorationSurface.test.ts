import {
  spaceSurfaceBounds,
  installSpaceSurfaceAttention,
} from '../utils/spaceDecorationSurface';
import { validateHookDecoration } from '../browser/hookVisuals';
const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});
it('clips the largest content region and keeps popup/header controls visible', () => {
  const stage = box(8, 160, 320, 500),
    regions = [box(0, 130, 340, 520), box(16, 170, 280, 80)];
  expect(spaceSurfaceBounds(stage, regions, [])).toEqual(box(8, 160, 320, 490));
  const popup = { bounds: box(20, 300, 100, 80), content: false };
  expect(spaceSurfaceBounds(stage, regions, [popup])).toEqual(
    box(16, 170, 280, 80),
  );
  expect(
    spaceSurfaceBounds(stage, regions, [{ bounds: stage, content: false }]),
  ).toBeUndefined();
});
it('permits a bounded full-content canvas without accepting arbitrary hosts or combined covers', () => {
  const value = {
    id: 'space',
    target: 'space',
    layer: 'foreground',
    renderer: 'canvas',
    script: 'scene.restore()',
    surface: { type: 'space-content', restoreOnHover: true, idleMs: 1000 },
    size: { width: 320, height: 768 },
  };
  expect(validateHookDecoration(value)).toEqual(value);
  expect(
    validateHookDecoration({
      ...value,
      surface: { type: 'space' },
      events: ['resize'],
    }),
  ).toMatchObject({ surface: { type: 'space' }, events: ['resize'] });
  for (const changes of [
    { surface: { type: 'frame' } },
    { surface: { type: 'space-content', selector: 'body' } },
    { surface: { type: 'space-content', restoreOnHover: 'yes' } },
    { surface: { type: 'space-content', idleMs: 999 } },
    { size: { width: 1025, height: 1024 } },
    { overlay: {} },
    { animation: { preset: 'hop' } },
    { layer: 'background' },
    { position: { anchor: 'bottom-right' } },
  ])
    expect(() => validateHookDecoration({ ...value, ...changes })).toThrow();
  expect(() =>
    validateHookDecoration({ ...value, surface: undefined }),
  ).toThrow();
});
describe('space attention', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(document, 'hasFocus').mockReturnValue(true);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    document.body.replaceChildren();
  });
  it('restores on hover and keyboard input; leaving resumes only after idle; cleanup cancels work', () => {
    const area = document.createElement('aside'),
      input = document.createElement('input');
    area.append(input);
    document.body.append(area);
    const notify = jest.fn(),
      stop = installSpaceSurfaceAttention(area, { idleMs: 1000 }, notify);
    jest.advanceTimersByTime(1000);
    expect(notify).toHaveBeenLastCalledWith(false);
    area.dispatchEvent(new Event('pointerenter'));
    expect(notify).toHaveBeenLastCalledWith(true);
    jest.advanceTimersByTime(2000);
    expect(notify).toHaveBeenLastCalledWith(true);
    area.dispatchEvent(new Event('pointerleave'));
    jest.advanceTimersByTime(999);
    expect(notify).toHaveBeenLastCalledWith(true);
    jest.advanceTimersByTime(1);
    expect(notify).toHaveBeenLastCalledWith(false);
    input.focus();
    expect(notify).toHaveBeenLastCalledWith(true);
    area.dispatchEvent(new Event('pointerleave'));
    jest.advanceTimersByTime(2000);
    expect(notify).toHaveBeenLastCalledWith(true);
    stop();
    expect(jest.getTimerCount()).toBe(0);
  });
  it('resumes when focus moves into a native webpage despite a stale sidebar active element', () => {
    const area = document.createElement('aside'),
      button = document.createElement('button');
    area.append(button);
    document.body.append(area);
    button.focus();
    const notify = jest.fn(),
      stop = installSpaceSurfaceAttention(area, { idleMs: 1000 }, notify);
    area.dispatchEvent(new Event('pointerleave'));
    jest.advanceTimersByTime(1000);
    expect(notify).toHaveBeenLastCalledWith(true);
    (document.hasFocus as jest.Mock).mockReturnValue(false);
    window.dispatchEvent(new Event('blur'));
    expect(document.activeElement).toBe(button);
    jest.advanceTimersByTime(999);
    expect(notify).toHaveBeenLastCalledWith(true);
    jest.advanceTimersByTime(1);
    expect(notify).toHaveBeenLastCalledWith(false);
    stop();
    expect(jest.getTimerCount()).toBe(0);
  });
  it('keeps interactive widgets visible while their native view receives focus', () => {
    const area = document.createElement('aside');
    document.body.append(area);
    const notify = jest.fn(),
      stop = installSpaceSurfaceAttention(
        area,
        { idleMs: 1000, interactive: true, restoreOnHover: false },
        notify,
      );
    jest.advanceTimersByTime(1000);
    expect(notify).toHaveBeenLastCalledWith(false);
    (document.hasFocus as jest.Mock).mockReturnValue(false);
    window.dispatchEvent(new Event('blur'));
    expect(notify).toHaveBeenLastCalledWith(false);
    area.dispatchEvent(new Event('focusin'));
    expect(notify).toHaveBeenLastCalledWith(true);
    stop();
    expect(jest.getTimerCount()).toBe(0);
  });
  it('allows scene-directed hover while always restoring on click, scroll and dragging', () => {
    const area = document.createElement('aside');
    document.body.append(area);
    const notify = jest.fn(),
      stop = installSpaceSurfaceAttention(
        area,
        { idleMs: 1000, restoreOnHover: false },
        notify,
      );
    jest.advanceTimersByTime(1000);
    area.dispatchEvent(new Event('pointerenter'));
    expect(notify).toHaveBeenLastCalledWith(false);
    area.dispatchEvent(new Event('pointerdown'));
    expect(notify).toHaveBeenLastCalledWith(true);
    area.dispatchEvent(new Event('scroll'));
    jest.advanceTimersByTime(1000);
    expect(notify).toHaveBeenLastCalledWith(false);
    area.dispatchEvent(new Event('dragstart'));
    jest.advanceTimersByTime(2000);
    expect(notify).toHaveBeenLastCalledWith(true);
    document.dispatchEvent(new Event('dragend'));
    jest.advanceTimersByTime(1000);
    expect(notify).toHaveBeenLastCalledWith(false);
    stop();
  });
});
