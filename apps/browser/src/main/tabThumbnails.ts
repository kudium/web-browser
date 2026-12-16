import type { TabThumbnail } from '../browser/tabThumbnails';
import type { WebContentsView } from 'electron';

/** Shared low-resolution capture for tab cards. Never activates or wakes a page. */
export async function captureTabThumbnail(view: WebContentsView) {
  const contents = view.webContents;
  if (!contents || contents.isDestroyed()) return undefined;
  const bounds = view.getBounds();
  const width = Math.min(2048, bounds.width);
  const height = Math.min(bounds.height, Math.round(width * 9 / 16));
  if (width < 1 || height < 1) return undefined;
  const image = await contents.capturePage({ x: 0, y: 0, width, height }, { stayHidden: true, stayAwake: false });
  if (contents.isDestroyed() || image.isEmpty()) return undefined;
  return `data:image/jpeg;base64,${image.resize({ width: Math.min(320, width), quality: 'good' }).toJPEG(65).toString('base64')}`;
}

interface CaptureRequest {
  id: string;
  identity: string;
  capture: () => Promise<string | undefined>;
  isCurrent: () => boolean;
}
/** One native capture at a time. No persistent files and no page activation. */
export class TabThumbnailCache {
  private frames = new Map<string, TabThumbnail>();
  private pending = new Map<string, CaptureRequest & { token: object }>();
  private tokens = new Map<string, object>();
  private attempted = new Map<string, number>();
  private busy = false;
  private enabled = false;
  private disposed = false;
  private bytes = 0;

  constructor(private readonly emit: (updates: TabThumbnail[]) => void,
    private readonly options: { now?: () => number; cooldown?: number; maxEntries?: number; maxBytes?: number; captureBudget?: number } = {}) {}

  setEnabled(enabled: boolean) {
    if (this.disposed || this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) this.clear();
  }

  snapshots() { return [...this.frames.values()]; }
  cached(id: string) { return this.frames.get(id); }

  request(request: CaptureRequest) {
    if (!this.enabled || this.disposed || !request.isCurrent()) return;
    const now = this.options.now?.() ?? Date.now();
    const previous = this.attempted.get(request.id);
    if (previous !== undefined && now - previous < (this.options.cooldown ?? 5000)) return;
    const frame = this.frames.get(request.id);
    if (frame) { this.frames.delete(request.id); this.frames.set(request.id, frame); }
    const token = {};
    this.tokens.set(request.id, token);
    this.pending.set(request.id, { ...request, token });
    while (this.pending.size > (this.options.maxEntries ?? 48)) {
      const id = this.pending.keys().next().value!;
      this.pending.delete(id); this.tokens.delete(id);
    }
    this.pump();
  }

  invalidate(id: string) {
    this.pending.delete(id); this.tokens.delete(id); this.attempted.delete(id);
    const frame = this.frames.get(id);
    if (!frame) return;
    this.bytes -= (frame.image?.length || 0) * 2;
    this.frames.delete(id);
    this.emit([{ id }]);
  }

  private clear() {
    const updates = [...this.frames.keys()].map(id => ({ id }));
    this.frames.clear(); this.pending.clear(); this.tokens.clear(); this.attempted.clear(); this.bytes = 0;
    if (updates.length) this.emit(updates);
  }

  dispose() { this.disposed = true; this.enabled = false; this.clear(); }

  private pump() {
    if (this.busy || !this.enabled || this.disposed) return;
    const next = this.pending.values().next().value;
    if (!next) return;
    this.pending.delete(next.id);
    if (!next.isCurrent()) { this.tokens.delete(next.id); this.pump(); return; }
    this.busy = true;
    const started = this.options.now?.() ?? Date.now();
    this.attempted.set(next.id, started);
    // A slow native capture stays the sole in-flight operation. Its result is
    // ignored after the budget. The budget allows for a cold first frame: a missed
    // one leaves a blank card until the next visit. Tab switching never awaits this promise.
    Promise.resolve().then(next.capture).then(image => {
      const elapsed = (this.options.now?.() ?? Date.now()) - started;
      if (!image || !image.startsWith('data:image/jpeg;base64,') || image.length > 65536 ||
          elapsed > (this.options.captureBudget ?? 1500) || !this.enabled || this.disposed ||
          this.tokens.get(next.id) !== next.token || !next.isCurrent()) return;
      const old = this.frames.get(next.id);
      this.bytes -= (old?.image?.length || 0) * 2;
      this.frames.delete(next.id);
      const frame = { id: next.id, identity: next.identity, image };
      this.frames.set(next.id, frame); this.bytes += image.length * 2;
      const updates: TabThumbnail[] = [frame];
      while (this.frames.size > (this.options.maxEntries ?? 48) || this.bytes > (this.options.maxBytes ?? 4 * 1024 * 1024)) {
        const id = this.frames.keys().next().value!;
        this.bytes -= this.frames.get(id)!.image!.length * 2;
        this.frames.delete(id); this.attempted.delete(id); updates.push({ id });
      }
      this.emit(updates);
    }).catch(() => {}).finally(() => {
      if (this.tokens.get(next.id) === next.token) this.tokens.delete(next.id);
      this.busy = false; this.pump();
    });
  }
}
