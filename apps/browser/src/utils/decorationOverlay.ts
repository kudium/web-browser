import {
  decorationFits,
  spaceDecorationContentSelector,
} from '../browser/hookVisuals';
export interface DecorationOverlayUpdate {
  attention: boolean;
  progress: number;
  step: number;
  concealing: boolean;
}
export interface DecorationOverlayOptions {
  idleMs?: number;
  stepMs?: number;
  contentOverlap?: boolean;
}
const contentSelector = spaceDecorationContentSelector;
const backgroundProperties = [
  'backgroundColor',
  'backgroundImage',
  'backgroundSize',
  'backgroundPosition',
  'backgroundRepeat',
  'backgroundOrigin',
  'backgroundClip',
] as const;

/** An opt-in, browser-owned cover. Reads only geometry/paint; writes only its own overlay. */
export function installDecorationOverlay(
  animal: HTMLElement,
  host: HTMLElement,
  options: DecorationOverlayOptions,
  onUpdate: (value: DecorationOverlayUpdate) => void,
) {
  const area = animal.closest<HTMLElement>('.workspace-sidebar');
  const stage = animal.closest<HTMLElement>('.hook-decoration-stage');
  if (!area || !stage) return () => {};
  const doc = area.ownerDocument,
    view = doc.defaultView!;
  let active = true,
    inside = area.matches(':hover'),
    dragging = false,
    step = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let bands: Array<{ x: number; y: number; width: number; height: number }> =
    [];
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const notify = (attention: boolean) =>
    onUpdate({
      attention,
      progress: bands.length ? step / bands.length : 0,
      step,
      concealing: bands.length > 0,
    });
  const restore = () => {
    cancel();
    step = 0;
    bands = [];
    // Cover pixels disappear synchronously; original content was never modified.
    host.replaceChildren();
    if (active) notify(true);
  };
  const canCover = () =>
    !inside &&
    !dragging &&
    !doc.hidden &&
    !view.matchMedia('(prefers-reduced-motion: reduce)').matches &&
    !view.matchMedia('(hover: none)').matches &&
    !(doc.hasFocus() && area.contains(doc.activeElement)) &&
    !area.closest('.sidebar-resizing');
  const paint = () => {
    const a = animal.getBoundingClientRect(),
      s = stage.getBoundingClientRect(),
      container = area.getBoundingClientRect();
    const controls = [
      ...area.querySelectorAll<HTMLElement>(
        'button,a,input,textarea,select,[role="button"],[role="tab"]',
      ),
    ];
    if (
      controls.length > 256 ||
      !decorationFits(
        a,
        s,
        !!options.contentOverlap,
        controls.map((control) => ({
          bounds: control.getBoundingClientRect(),
          content: !!control.closest(contentSelector),
        })),
      )
    )
      return false;
    const ancestors = [
      area.closest<HTMLElement>('.radix-themes'),
      area.closest<HTMLElement>('.workspace'),
      area,
    ].filter((n): n is HTMLElement => !!n);
    const layers: HTMLDivElement[] = [];
    const canvas = doc.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d');
    let opaque = false;
    for (const node of [...new Set(ancestors)]) {
      const css = view.getComputedStyle(node),
        b = node.getBoundingClientRect();
      if (
        css.backgroundAttachment === 'fixed' ||
        (css.backgroundBlendMode &&
          css.backgroundBlendMode
            .split(',')
            .some((v) => v.trim() !== 'normal')) ||
        (css.mixBlendMode && css.mixBlendMode !== 'normal') ||
        (css.filter && css.filter !== 'none')
      )
        return false;
      if (ctx) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = css.backgroundColor;
        ctx.fillRect(0, 0, 1, 1);
        const alpha = ctx.getImageData(0, 0, 1, 1).data[3];
        // Backdrop blur over a translucent layer cannot be reconstructed without page pixels.
        if (
          css.backdropFilter &&
          css.backdropFilter !== 'none' &&
          alpha !== 255
        )
          return false;
        opaque ||= alpha === 255;
      }
      const layer = doc.createElement('div');
      layer.className = 'decoration-cover-paint';
      for (const name of backgroundProperties) layer.style[name] = css[name];
      // Match the original background positioning area, including gradient/image coordinates.
      layer.style.left = `${b.left - container.left + node.clientLeft}px`;
      layer.style.top = `${b.top - container.top + node.clientTop}px`;
      layer.style.width = `${node.clientWidth}px`;
      layer.style.height = `${node.clientHeight}px`;
      layers.push(layer);
    }
    if (!opaque) return false;
    const rectangles = [...area.querySelectorAll<HTMLElement>(contentSelector)]
      .filter((node) => !node.closest('.sidebar-outgoing'))
      .map((node) => {
        const b = node.getBoundingClientRect();
        const children = [...node.children]
          .slice(0, 256)
          .map((n) => n.getBoundingClientRect())
          .filter(
            (c) => c.width && c.height && c.bottom > b.top && c.top < b.bottom,
          );
        return {
          left: b.left,
          right: b.right,
          top: children.length
            ? Math.max(b.top, Math.min(...children.map((c) => c.top)))
            : b.top,
          bottom: children.length
            ? Math.min(b.bottom, Math.max(...children.map((c) => c.bottom)))
            : b.bottom,
        };
      })
      .map((b) => ({
        left: Math.max(b.left, container.left),
        right: Math.min(b.right, container.right),
        top: Math.max(b.top, container.top),
        bottom: Math.min(b.bottom, container.bottom),
      }))
      .filter((b) => b.right > b.left && b.bottom > b.top)
      .sort((a, b) => b.bottom - a.bottom);
    const sliceHeight = Math.max(
      48,
      Math.ceil(rectangles.reduce((sum, b) => sum + b.bottom - b.top, 0) / 22),
    );
    for (const b of rectangles) {
      for (let y = b.bottom; y > b.top; y -= sliceHeight)
        bands.push({
          x: b.left - container.left,
          y: Math.max(b.top, y - sliceHeight) - container.top,
          width: b.right - b.left,
          height: Math.min(sliceHeight, y - b.top),
        });
    }
    // Small fixed slices, not row extraction or content inspection. Bounded to 24 bites.
    bands = bands.slice(0, 24);
    if (!bands.length) return false;
    const surface = doc.createElement('div');
    surface.className = 'decoration-cover-surface';
    surface.style.width = `${area.clientWidth}px`;
    surface.style.height = `${area.clientHeight}px`;
    surface.append(...layers);
    host.append(surface);
    return true;
  };
  const bite = () => {
    timer = undefined;
    if (!active || !canCover()) {
      restore();
      return;
    }
    if (!bands.length && !paint()) {
      if (active) notify(false);
      return;
    }
    const band = bands[step++];
    if (!band) return;
    const mask = doc.createElement('div');
    mask.className = 'decoration-cover-bite';
    Object.assign(mask.style, {
      left: `${band.x}px`,
      top: `${band.y}px`,
      width: `${band.width}px`,
      height: `${band.height}px`,
    });
    // Duplicate only browser-generated paint layers, never the sidebar/content DOM.
    const surface = host.firstElementChild as HTMLElement;
    const picture = surface.cloneNode(true) as HTMLElement;
    picture.style.left = `${-band.x}px`;
    picture.style.top = `${-band.y}px`;
    mask.append(picture);
    host.append(mask);
    notify(false);
    if (step < bands.length) timer = setTimeout(bite, options.stepMs ?? 2400);
  };
  const queue = () => {
    cancel();
    if (canCover() && !step) timer = setTimeout(bite, options.idleMs ?? 4000);
  };
  const enter = () => {
    inside = true;
    dragging = false;
    restore();
  };
  const leave = () => {
    inside = false;
    queue();
  };
  const focus = () => {
    restore();
    queue();
  };
  const focusOut = (event: FocusEvent) => {
    if (!event.relatedTarget || !area.contains(event.relatedTarget as Node))
      queue();
  };
  const drag = () => {
    dragging = true;
    restore();
  };
  const endDrag = () => {
    dragging = false;
  };
  const hidden = () => {
    if (doc.hidden) restore();
  };
  const media = view.matchMedia('(prefers-reduced-motion: reduce)'),
    hover = view.matchMedia('(hover: none)');
  const changed = () => restore();
  const resize = new ResizeObserver(() => {
    if (step) restore();
  });
  resize.observe(area);
  resize.observe(stage);
  // Invalidate the illusion when retained content/paint changes, without scanning on each frame.
  const changes = new MutationObserver((records) => {
    if (
      records.some(
        (r) =>
          !host.contains(r.target as Node) &&
          !(r.target as Element).closest?.('.hook-decoration-stage'),
      )
    ) {
      if (step) restore();
    }
  });
  changes.observe(area, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'src', 'aria-expanded'],
  });
  for (const node of [
    area.closest('.workspace'),
    area.closest('.radix-themes'),
  ])
    if (node)
      changes.observe(node, {
        attributes: true,
        attributeFilter: ['class', 'style', 'data-hook-frame'],
      });
  changes.observe(doc.head, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  area.addEventListener('pointerenter', enter);
  area.addEventListener('pointerleave', leave);
  area.addEventListener('pointerdown', focus, true);
  area.addEventListener('focusin', focus);
  area.addEventListener('focusout', focusOut);
  area.addEventListener('scroll', focus, true);
  view.addEventListener('dragstart', drag, true);
  view.addEventListener('dragend', endDrag, true);
  view.addEventListener('drop', endDrag, true);
  view.addEventListener('focus', focus);
  doc.addEventListener('visibilitychange', hidden);
  media.addEventListener('change', changed);
  hover.addEventListener('change', changed);
  notify(true);
  queue();
  return () => {
    active = false;
    restore();
    resize.disconnect();
    changes.disconnect();
    area.removeEventListener('pointerenter', enter);
    area.removeEventListener('pointerleave', leave);
    area.removeEventListener('pointerdown', focus, true);
    area.removeEventListener('focusin', focus);
    area.removeEventListener('focusout', focusOut);
    area.removeEventListener('scroll', focus, true);
    view.removeEventListener('dragstart', drag, true);
    view.removeEventListener('dragend', endDrag, true);
    view.removeEventListener('drop', endDrag, true);
    view.removeEventListener('focus', focus);
    doc.removeEventListener('visibilitychange', hidden);
    media.removeEventListener('change', changed);
    hover.removeEventListener('change', changed);
  };
}
