import { useEffect, useRef } from 'react';

const findEvent = 'kudium-developer-find';

/** Native menu accelerators reach the workspace before the editor's DOM keymap. */
export function requestFocusedDeveloperFind(doc: Document = document) {
  const target = doc.activeElement?.closest('[data-developer-find]');
  if (!target || target.closest('[hidden], [inert], [aria-hidden="true"]'))
    return false;
  const EventClass = doc.defaultView?.Event || Event;
  return !target.dispatchEvent(new EventClass(findEvent, { cancelable: true }));
}

export function useDeveloperFind(
  getTarget: () => HTMLElement | null | undefined,
  find: () => void,
) {
  const callback = useRef(find);
  callback.current = find;
  useEffect(() => {
    const target = getTarget();
    if (!target) return undefined;
    target.setAttribute('data-developer-find', '');
    const onFind = (event: Event) => {
      event.preventDefault();
      callback.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'f'
      ) {
        event.preventDefault();
        event.stopPropagation();
        callback.current();
      }
    };
    target.addEventListener(findEvent, onFind);
    target.addEventListener('keydown', onKeyDown, true);
    return () => {
      target.removeEventListener(findEvent, onFind);
      target.removeEventListener('keydown', onKeyDown, true);
      target.removeAttribute('data-developer-find');
    };
  }, [getTarget]);
}
