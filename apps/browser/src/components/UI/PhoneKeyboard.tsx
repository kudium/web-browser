import { useLayoutEffect, useRef } from 'react';
import type { PhoneKey } from '../../browser/devices';

// One short-lived queue per click. The phone must acknowledge that tap before
// any text leaves the renderer. Never replay input after losing focus.
export function usePhoneKeyboard(
  enabled: boolean,
  send: (input: PhoneKey | { key: 'backspace' }) => Promise<boolean>,
) {
  const field = useRef<HTMLTextAreaElement>(null);
  const session = useRef<
    | {
        queue: PhoneKey[];
        busy: boolean;
        timer?: ReturnType<typeof setTimeout>;
      }
    | undefined
  >(undefined);
  const stop = () => {
    clearTimeout(session.current?.timer);
    session.current = undefined;
    if (field.current) {
      field.current.value = '';
      field.current.blur();
    }
  };
  useLayoutEffect(() => {
    const win = field.current?.ownerDocument.defaultView;
    win?.addEventListener('blur', stop);
    return () => {
      win?.removeEventListener('blur', stop);
      stop();
    };
  }, [enabled]);
  const flush = async () => {
    const current = session.current;
    if (!current || current.busy) return;
    current.busy = true;
    while (current === session.current && current.queue.length) {
      const input = current.queue.shift()!;
      const ok = await send(input);
      if (
        (!ok || ('key' in input && input.key === 'enter')) &&
        current === session.current
      )
        stop();
    }
    current.busy = false;
  };
  const start = async (tap: Promise<boolean>) => {
    stop();
    if (!enabled || !field.current) return;
    session.current = { queue: [], busy: true };
    const current = session.current;
    field.current.focus({ preventScroll: true });
    if (field.current.ownerDocument.activeElement !== field.current)
      return stop();
    const ok = await tap;
    if (current !== session.current) return;
    if (!ok) return stop();
    current.busy = false;
    void flush();
  };
  const append = (input: PhoneKey | { key: 'backspace' }) => {
    const current = session.current;
    if (!current) return;
    const last = current.queue.at(-1);
    if (last && 'text' in last && 'text' in input) last.text += input.text;
    else if (
      last &&
      'text' in last &&
      'key' in input &&
      input.key === 'backspace'
    ) {
      last.text = Array.from(last.text).slice(0, -1).join('');
      if (!last.text) current.queue.pop();
    } else if ('key' in input && input.key === 'backspace') {
      // Already dispatched text can only be deleted reliably on the phone.
      // Don't guess a screen coordinate or inject a control character.
      void send(input);
      return;
    } else current.queue.push(input);
    clearTimeout(current.timer);
    if ('key' in input) void flush();
    else current.timer = setTimeout(flush, 90);
  };
  const commit = (element: HTMLTextAreaElement) => {
    if (element.value) append({ text: element.value });
    element.value = '';
  };
  const keyboard = (
    <textarea
      className="phone-keyboard"
      aria-label="Type on phone. Escape stops typing."
      ref={field}
      tabIndex={-1}
      spellCheck={false}
      autoComplete="off"
      autoCapitalize="off"
      autoCorrect="off"
      disabled={!enabled}
      onBlur={stop}
      onInput={(e) => {
        if (!(e.nativeEvent as InputEvent).isComposing) commit(e.currentTarget);
      }}
      onCompositionEnd={(e) => commit(e.currentTarget)}
      onKeyDown={(e) => {
        if (
          e.nativeEvent.isComposing ||
          e.metaKey ||
          e.ctrlKey ||
          e.altKey ||
          e.key === 'Tab'
        )
          return;
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          stop();
        }
        if (e.key === 'Enter' || e.key === 'Backspace') {
          e.preventDefault();
          if (!e.repeat)
            append({ key: e.key === 'Enter' ? 'enter' : 'backspace' });
        }
      }}
    />
  );
  return { start, stop, keyboard };
}
