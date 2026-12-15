/* Optional shortcut metadata follows native control defaults. */
/* eslint-disable react/require-default-props */
import { useContext, useEffect, useRef } from 'react';
import { type ShortcutAction, displayBinding } from '../../browser/shortcuts';
import { useShortcutBinding } from '../../utils/hooks/useShortcutBinding';
import { registerShortcutHint } from '../../utils/shortcutHints';
import { AssistantPanelDocumentContext } from './AssistantPanelContext';

export function shortcutPresentation(binding?: string) {
  if (!binding) return undefined;
  const mac =
    window.electron?.platform === 'darwin' ||
    (!window.electron?.platform && /Mac/.test(navigator.platform));
  return {
    label: displayBinding(binding, mac),
    // The user is already holding Mod. Show the remaining keys so adjacent
    // icon controls can teach shortcuts without repeating Command on every badge.
    compact: displayBinding(
      binding
        .split('+')
        .filter((part) => part !== 'Mod')
        .join('+'),
      mac,
    )
      .replaceAll(' + ', mac ? '' : '+')
      .replaceAll('Shift', mac ? '⇧' : 'Shift')
      .replaceAll('Ctrl', mac ? '⌃' : 'Ctrl'),
    aria: binding
      .split('+')
      .map(
        (part) =>
          ({ Mod: mac ? 'Meta' : 'Control', Alt: 'Alt', Key: '' })[part] ||
          part.replace(/^Key|^Digit/, ''),
      )
      .join('+'),
  };
}

/** Place inside any control to opt into the document's shared hint overlay. */
export function ShortcutHint({ action }: { action: ShortcutAction }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const panelDocument = useContext(AssistantPanelDocumentContext);
  const binding = useShortcutBinding(action);
  const label = shortcutPresentation(binding)?.compact;
  useEffect(() => {
    if (!anchor.current || !label) return undefined;
    return registerShortcutHint(anchor.current, label);
  }, [label, panelDocument]);
  return (
    <span ref={anchor} className="shortcut-hint-anchor" aria-hidden="true" />
  );
}
