import { useCallback, useRef } from 'react';

// The OS double-click interval can be much longer than an intentional rename.
// Do not delay single-click navigation or group expansion to wait for it.
export const RAPID_DOUBLE_CLICK_MS = 250;
type Click = { button: number; detail: number; timeStamp: number };

export function useRapidDoubleClick() {
  const last = useRef<
    { key: string; time: number; ready: boolean } | undefined
  >(undefined);
  const record = useCallback((key: string, event: Click) => {
    const previous = last.current;
    const elapsed = previous ? event.timeStamp - previous.time : Infinity;
    last.current =
      event.button === 0 && event.detail > 0
        ? {
            key,
            time: event.timeStamp,
            ready:
              event.detail === 2 &&
              previous?.key === key &&
              elapsed >= 0 &&
              elapsed <= RAPID_DOUBLE_CLICK_MS,
          }
        : undefined;
  }, []);
  const consume = useCallback((key: string, event: Click) => {
    const click = last.current;
    last.current = undefined;
    return (
      !!click?.ready &&
      click.key === key &&
      event.button === 0 &&
      event.detail === 2 &&
      event.timeStamp >= click.time &&
      event.timeStamp - click.time <= RAPID_DOUBLE_CLICK_MS
    );
  }, []);
  return { record, consume };
}
