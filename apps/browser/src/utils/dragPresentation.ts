// The top layer escapes the pager's transforms and scroll clips without moving
// the React host or losing the handle's pointer capture.
export function liftItem(source: HTMLElement, x: number, y: number) {
  const doc = source.ownerDocument;
  const start = source.getBoundingClientRect();
  const fraction = (x - start.left) / Math.max(1, start.width);
  const offset = y - start.top;
  const slot = doc.createElement('div');
  slot.className = 'drag-destination';
  slot.setAttribute('aria-hidden', 'true');
  slot.style.height = start.height + 'px';
  source.before(slot);
  source.setAttribute('popover', 'manual');
  source.classList.add('drag-lift');
  source.style.width = start.width + 'px';
  source.showPopover();
  let width = start.width;
  let previous: Element | null = source;
  const reduced = doc.defaultView?.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches;
  function position(clientX: number, clientY: number) {
    source.style.transform =
      'translate3d(' +
      Math.round(clientX - width * fraction) +
      'px,' +
      Math.round(clientY - offset) +
      'px,0)';
  }
  position(x, y);
  function place(parent: HTMLElement | null, before: HTMLElement | null) {
    if (parent === slot.parentElement && previous === before) return;
    const neighbors = new Set<HTMLElement>();
    if (!reduced)
      for (const container of [slot.parentElement, parent]) {
        if (container)
          for (const child of Array.from(container.children)) {
            if (child !== slot && child !== source)
              neighbors.add(child as HTMLElement);
          }
      }
    const tops = new Map(
      Array.from(neighbors, (item) => [item, item.getBoundingClientRect().top]),
    );
    previous = before;
    if (parent) {
      width = parent.clientWidth;
      source.style.width = width + 'px';
      slot.style.height = source.offsetHeight + 'px';
      parent.insertBefore(slot, before);
    } else slot.remove();
    for (const [item, top] of tops) {
      const dy = top - item.getBoundingClientRect().top;
      if (dy)
        item.animate([{ translate: '0 ' + dy + 'px' }, { translate: '0 0' }], {
          duration: 160,
          easing: 'cubic-bezier(.2,.8,.2,1)',
        });
    }
  }
  function release(animate = true) {
    const from = source.getBoundingClientRect();
    slot.remove();
    if (source.matches(':popover-open')) source.hidePopover();
    source.removeAttribute('popover');
    source.classList.remove('drag-lift');
    source.style.removeProperty('width');
    source.style.removeProperty('transform');
    if (!reduced && animate)
      requestAnimationFrame(() => {
        if (!source.isConnected || source.matches(':popover-open')) return;
        const to = source.getBoundingClientRect();
        if (!to.width) return;
        source.animate(
          [
            {
              transform:
                'translate(' +
                (from.x - to.x) +
                'px,' +
                (from.y - to.y) +
                'px) scaleX(' +
                from.width / to.width +
                ')',
              transformOrigin: 'top left',
            },
            { transform: 'none', transformOrigin: 'top left' },
          ],
          { duration: 170, easing: 'cubic-bezier(.2,.8,.2,1)' },
        );
      });
  }
  return { position, place, release };
}
