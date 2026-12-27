export type AmbientSettings = {
  intensity: number;
  smooth: boolean;
  sidebar: boolean;
  toolbar: boolean;
  frame: boolean;
};
// Shared by the live layer and the panel text contrast calculation.
export const maxPanelTint = 0.2;
export const ambientDefaults: AmbientSettings = {
  intensity: 60,
  smooth: true,
  sidebar: true,
  toolbar: true,
  frame: true,
};
export function validAmbient(value: unknown): value is AmbientSettings {
  if (!value || typeof value !== 'object') return false;
  const v = value as AmbientSettings;
  return (
    Object.keys(v).length === 5 &&
    Number.isInteger(v.intensity) &&
    v.intensity >= 0 &&
    v.intensity <= 100 &&
    [v.smooth, v.sidebar, v.toolbar, v.frame].every(
      (x) => typeof x === 'boolean',
    )
  );
}
export type AmbientSample = Readonly<{
  left: string;
  center: string;
  right: string;
  brightness: number;
  source: 'video' | 'image' | 'canvas';
}>;

// Embedded in the isolated preload. Keep self-contained and origin-clean.
export function installAmbient(
  ipc: Pick<import('electron').IpcRenderer, 'send' | 'on'>,
) {
  type Media = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
  const listeners = new Set<(sample: AmbientSample | null) => void>();
  let current: AmbientSample | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let enabled = false;
  let idle: number | undefined;
  let motion: MediaQueryList | undefined;
  let canvas: HTMLCanvasElement | undefined;
  let previous: Media | undefined;
  let previousTime = -1;
  let previousURL = '';
  let blocked: Media | undefined;
  let slow = 0;
  let lastRGB: number[] = [];
  function publish(next: AmbientSample | null) {
    if (current === next) return;
    current = next && Object.freeze(next);
    ipc.send('ambient-palette', current);
    [...listeners].forEach((listener) => listener(current));
  }
  function findMedia() {
    let best: Media | undefined;
    let score = 0;
    const w = innerWidth,
      h = innerHeight;
    // Bound hit testing even on infinite feeds. Include media behind player controls.
    const seen = new Set<Element>();
    for (const [x, y] of [
      [0.5, 0.45],
      [0.29, 0.35],
      [0.71, 0.58],
    ]) {
      for (const el of document.elementsFromPoint(x * w, y * h).slice(0, 12)) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (!(
          el instanceof HTMLVideoElement ||
          el instanceof HTMLImageElement ||
          el instanceof HTMLCanvasElement
        ))
          continue;
        const r = el.getBoundingClientRect();
        const area =
          (Math.min(w, r.right) - Math.max(0, r.left)) *
          (Math.min(h, r.bottom) - Math.max(0, r.top));
        if (area < w * h * 0.06 || getComputedStyle(el).opacity === '0')
          continue;
        const rank =
          area * (el instanceof HTMLVideoElement && !el.paused ? 10 : 1);
        if (rank > score) {
          score = rank;
          best = el;
        }
      }
    }
    return best;
  }
  function sample() {
    const media = findMedia();
    const video = media instanceof HTMLVideoElement;
    const image = media instanceof HTMLImageElement;
    const url = video || image ? media.currentSrc : '';
    if (media !== previous || previousURL !== url) {
      previous = media;
      previousURL = url;
      previousTime = -1;
      blocked = undefined;
    }
    if (
      !media ||
      blocked === media ||
      (video && (media.readyState < 2 || media.mediaKeys)) ||
      (image && (!media.complete || !media.naturalWidth))
    ) {
      publish(null);
      return 1200;
    }
    const delay = image || (video && media.paused) ? 1200 : 250;
    if (
      current &&
      ((video && media.currentTime === previousTime) ||
        (image && previousTime === 0))
    )
      return delay;
    canvas ??= document.createElement('canvas');
    if (canvas.width !== 12) {
      canvas.width = 12;
      canvas.height = 6;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) return 2000;
    ctx.clearRect(0, 0, 12, 6);
    let pixels: Uint8ClampedArray;
    try {
      ctx.drawImage(media, 0, 0, 12, 6);
      pixels = ctx.getImageData(0, 0, 12, 6).data;
    } catch (error) {
      if ((error as Error).name === 'SecurityError') blocked = media;
      canvas = undefined;
      publish(null);
      return 1500;
    }
    previousTime = video ? media.currentTime : 0;
    const sums = new Array<number>(9).fill(0),
      counts = [0, 0, 0];
    for (let i = 0; i < 72; i++) {
      if (pixels[i * 4 + 3] < 128) continue;
      const zone = Math.floor((i % 12) / 4);
      counts[zone]++;
      for (let c = 0; c < 3; c++) sums[zone * 3 + c] += pixels[i * 4 + c];
    }
    if (counts.some((n) => !n)) {
      publish(null);
      return delay;
    }
    const rgb = sums.map((sum, i) =>
      Math.round(sum / counts[Math.floor(i / 3)]),
    );
    const source = video ? 'video' : image ? 'image' : 'canvas';
    if (
      current?.source === source &&
      rgb.every((n, i) => Math.abs(n - lastRGB[i]) < 6)
    )
      return delay;
    lastRGB = rgb;
    const hex = (offset: number) =>
      '#' +
      rgb
        .slice(offset, offset + 3)
        .map((n) => n.toString(16).padStart(2, '0'))
        .join('');
    const brightness =
      Math.round(
        (rgb.reduce((s, n, i) => s + n * [0.2126, 0.7152, 0.0722][i % 3], 0) /
          765) *
          100,
      ) / 100;
    publish({
      left: hex(0),
      center: hex(3),
      right: hex(6),
      brightness,
      source,
    });
    return delay;
  }
  function schedule(delay: number) {
    timer = setTimeout(() => {
      idle = window.requestIdleCallback(tick);
    }, delay);
  }
  function tick() {
    idle = undefined;
    if (!enabled || document.hidden || motion?.matches) return;
    const start = performance.now();
    let delay = 1500;
    try {
      delay = sample();
    } catch {
      publish(null);
    }
    // Back off on expensive readbacks. Never queue frames.
    slow = performance.now() - start > 5 ? 5 : Math.max(0, slow - 1);
    schedule(slow ? Math.max(1000, delay) : delay);
  }
  function reset() {
    clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    idle = undefined;
    canvas = undefined;
    previous = undefined;
    blocked = undefined;
    publish(null);
    if (enabled && !document.hidden && !motion?.matches) schedule(120);
  }
  ipc.on('ambient-enabled', (_event, value) => {
    if (enabled === (value === true)) return;
    enabled = value === true;
    if (enabled) {
      motion = window.matchMedia('(prefers-reduced-motion: reduce)');
      motion.addEventListener('change', reset);
      document.addEventListener('visibilitychange', reset);
    } else {
      motion?.removeEventListener('change', reset);
      document.removeEventListener('visibilitychange', reset);
    }
    reset();
  });
  return {
    get current() {
      return current;
    },
    listeners,
  };
}
