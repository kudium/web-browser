import { decorationFits, type DecorationBounds } from '../browser/hookVisuals';
/** Largest visible content viewport; never infer titles, tabs or app data. */
export function spaceSurfaceBounds(
  stage: DecorationBounds,
  regions: DecorationBounds[],
  controls: Array<{ bounds: DecorationBounds; content: boolean }>,
) {
  return regions
    .map((r) => {
      const left = Math.max(r.left, stage.left),
        right = Math.min(r.right, stage.right),
        top = Math.max(r.top, stage.top),
        bottom = Math.min(r.bottom, stage.bottom);
      return {
        left,
        right,
        top,
        bottom,
        width: right - left,
        height: bottom - top,
      };
    })
    .filter((b) => decorationFits(b, stage, true, controls))
    .sort((a, b) => b.width * b.height - a.width * a.height)[0];
}
/** Click-through painting. User input restores it independently of hook cooperation. */
export function installSpaceSurfaceAttention(
  area: HTMLElement,
  options: { restoreOnHover?: boolean; idleMs?: number; interactive?: boolean },
  notify: (attention: boolean) => void,
) {
  const doc = area.ownerDocument,
    view = doc.defaultView!;
  let inside = area.matches(':hover'),
    dragging = false,
    active = true,
    timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const restore = () => {
    cancel();
    if (active) notify(true);
  };
  const queue = () => {
    cancel();
    if (
      dragging ||
      (inside && (options.restoreOnHover !== false || options.interactive)) ||
      (doc.hasFocus() && area.contains(doc.activeElement))
    )
      return;
    timer = setTimeout(() => {
      timer = undefined;
      if (
        active &&
        !dragging &&
        !(
          inside &&
          (options.restoreOnHover !== false || options.interactive)
        ) &&
        !(doc.hasFocus() && area.contains(doc.activeElement))
      )
        notify(false);
    }, options.idleMs ?? 4000);
  };
  const enter = () => {
    inside = true;
    if (options.restoreOnHover !== false) restore();
  };
  const leave = () => {
    inside = false;
    queue();
  };
  const focus = () => restore();
  const blur = () => {
    restore();
    queue();
  };
  const scroll = () => {
    restore();
    queue();
  };
  const drag = () => {
    dragging = true;
    restore();
  };
  const drop = () => {
    dragging = false;
    queue();
  };
  area.addEventListener('pointerenter', enter);
  area.addEventListener('pointerleave', leave);
  area.addEventListener('pointerdown', focus, true);
  area.addEventListener('focusin', focus);
  area.addEventListener('focusout', queue);
  area.addEventListener('scroll', scroll, true);
  area.addEventListener('dragstart', drag, true);
  doc.addEventListener('dragend', drop, true);
  doc.addEventListener('drop', drop, true);
  const pageBlur = () => {
    if (!options.interactive) blur();
  };
  view.addEventListener('blur', pageBlur);
  view.addEventListener('focus', blur);
  restore();
  queue();
  return () => {
    active = false;
    cancel();
    area.removeEventListener('pointerenter', enter);
    area.removeEventListener('pointerleave', leave);
    area.removeEventListener('pointerdown', focus, true);
    area.removeEventListener('focusin', focus);
    area.removeEventListener('focusout', queue);
    area.removeEventListener('scroll', scroll, true);
    area.removeEventListener('dragstart', drag, true);
    doc.removeEventListener('dragend', drop, true);
    doc.removeEventListener('drop', drop, true);
    view.removeEventListener('blur', pageBlur);
    view.removeEventListener('focus', blur);
  };
}
