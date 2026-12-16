import { useLayoutEffect, useState, type ChangeEvent, type RefObject } from 'react';

/**
 * Shows the rest of an address after the caret, selected, so the next letter
 * replaces it and deleting removes it. `typed` stays what the person entered.
 */
export function useInlineCompletion(input: RefObject<HTMLInputElement | null>, typed: string, suffix: string) {
  const [allowed, setAllowed] = useState(false);
  const shown = allowed && typed ? suffix : '';
  useLayoutEffect(() => {
    const field = input.current;
    if (!shown || !field || document.activeElement !== field || field.value !== typed + shown) return;
    field.setSelectionRange(typed.length, typed.length + shown.length);
  }, [input, typed, shown]);
  return {
    suffix: shown,
    /** Call for every edit before reading the suffix. */
    track(event: ChangeEvent<HTMLInputElement>) {
      const native = event.nativeEvent as InputEvent;
      const field = event.target;
      setAllowed(!native.isComposing && !/^(delete|history|insertFrom)/.test(native.inputType || '') &&
        field.selectionStart === field.value.length);
    },
    dismiss: () => setAllowed(false),
  };
}
