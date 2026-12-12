/** Per-tab device and media emulation. Never changes the browser's theme. */
import { setAIPageColorScheme } from './aiPageColorScheme';
import type { WebContents } from 'electron';

export interface AIViewport {
  width: number;
  height: number;
  mobile: boolean;
  deviceScale?: number;
  colorScheme?: 'light' | 'dark';
}
export type AIViewportRequest = { reset: true } | ({ reset?: false } & AIViewport);

export const AI_VIEWPORT_LIMITS = { min: 200, max: 4096, scaleMin: 0.5, scaleMax: 3 } as const;

/** Validate the tool arguments; `reset: true` alone clears the emulation. */
export function aiViewportRequest(args: Record<string, unknown>): AIViewportRequest {
  if (args.reset === true) return { reset: true };
  if (args.reset !== undefined && args.reset !== false) throw new Error('reset must be boolean.');
  const dimension = (value: unknown, name: string) => {
    if (!Number.isInteger(value) || Number(value) < AI_VIEWPORT_LIMITS.min || Number(value) > AI_VIEWPORT_LIMITS.max)
      throw new Error(`${name} must be an integer from ${AI_VIEWPORT_LIMITS.min} to ${AI_VIEWPORT_LIMITS.max}.`);
    return Number(value);
  };
  const viewport: AIViewport = {
    width: dimension(args.width, 'width'),
    height: dimension(args.height, 'height'),
    mobile: args.mobile === true,
  };
  if (args.mobile !== undefined && typeof args.mobile !== 'boolean') throw new Error('mobile must be boolean.');
  if (args.deviceScale !== undefined) {
    const scale = Number(args.deviceScale);
    if (!Number.isFinite(scale) || scale < AI_VIEWPORT_LIMITS.scaleMin || scale > AI_VIEWPORT_LIMITS.scaleMax)
      throw new Error(`deviceScale must be between ${AI_VIEWPORT_LIMITS.scaleMin} and ${AI_VIEWPORT_LIMITS.scaleMax}.`);
    viewport.deviceScale = scale;
  }
  if (args.colorScheme !== undefined) {
    if (args.colorScheme !== 'light' && args.colorScheme !== 'dark')
      throw new Error('colorScheme must be light or dark.');
    viewport.colorScheme = args.colorScheme;
  }
  return viewport;
}

export class AIViewports {
  private applied = new Map<
    number,
    { contents: WebContents; viewport: AIViewport }
  >();

  async apply(
    contents: WebContents,
    viewport: AIViewport,
    signal?: AbortSignal,
  ) {
    signal?.throwIfAborted();
    if (contents.isDestroyed())
      throw new Error('Tab closed before the viewport changed.');
    // Establish the media connection first, so a foreign debugger or failure
    // cannot silently apply a viewport that was reported as rejected.
    try {
      await setAIPageColorScheme(contents, this, viewport.colorScheme, signal);
      signal?.throwIfAborted();
      contents.enableDeviceEmulation({
        screenPosition: viewport.mobile ? 'mobile' : 'desktop',
        screenSize: { width: viewport.width, height: viewport.height },
        viewPosition: { x: 0, y: 0 },
        deviceScaleFactor: viewport.deviceScale ?? 0,
        viewSize: { width: viewport.width, height: viewport.height },
        scale: 1,
      });
    } catch (error) {
      await setAIPageColorScheme(contents, this).catch(() => {});
      if (this.applied.has(contents.id) && !contents.isDestroyed())
        contents.disableDeviceEmulation();
      this.applied.delete(contents.id);
      throw error;
    }
    const firstApplication = !this.applied.has(contents.id);
    this.applied.set(contents.id, { contents, viewport });
    if (firstApplication)
      contents.once('destroyed', () => this.applied.delete(contents.id));
    return this.describe(contents);
  }

  describe(contents: WebContents) {
    const entry = this.applied.get(contents.id);
    return entry
      ? { emulated: true as const, ...entry.viewport }
      : { emulated: false as const };
  }

  async reset(contents: WebContents) {
    const entry = this.applied.get(contents.id);
    this.applied.delete(contents.id);
    if (entry && !contents.isDestroyed()) {
      try {
        contents.disableDeviceEmulation();
      } finally {
        await setAIPageColorScheme(contents, this);
      }
    }
    return { emulated: false as const };
  }

  /** Await cleanup at run end. Disposed/closed tabs require no OS theme changes. */
  async resetAll() {
    const entries = [...this.applied.values()];
    await Promise.all(entries.map(({ contents }) => this.reset(contents)));
  }
}
