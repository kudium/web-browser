type TerminalKey = Pick<
  KeyboardEvent,
  'key' | 'metaKey' | 'altKey' | 'ctrlKey' | 'shiftKey'
>;

export type TerminalShortcut =
  | { input: string }
  | { scroll: 'top' | 'bottom' };

/**
 * macOS text-navigation shortcuts translated into the readline/zle sequences
 * that Terminal and iTerm send. xterm.js ignores Command+arrows and sends
 * modifier-encoded arrows for Option, which most shells do not bind.
 */
export function terminalShortcut(
  event: TerminalKey,
): TerminalShortcut | undefined {
  if (event.ctrlKey || event.shiftKey || event.metaKey === event.altKey)
    return undefined;
  if (event.metaKey) {
    switch (event.key) {
      case 'ArrowLeft':
        return { input: '\x01' }; // Beginning of line.
      case 'ArrowRight':
        return { input: '\x05' }; // End of line.
      case 'Backspace':
        return { input: '\x15' }; // Delete to beginning of line.
      case 'Delete':
        return { input: '\x0b' }; // Delete to end of line.
      case 'ArrowUp':
      case 'Home':
        return { scroll: 'top' };
      case 'ArrowDown':
      case 'End':
        return { scroll: 'bottom' };
      default:
        return undefined;
    }
  }
  switch (event.key) {
    case 'ArrowLeft':
      return { input: '\x1bb' }; // Previous word.
    case 'ArrowRight':
      return { input: '\x1bf' }; // Next word.
    case 'Delete':
      return { input: '\x1bd' }; // Delete next word.
    default:
      return undefined; // Option+Backspace already sends ESC DEL.
  }
}
