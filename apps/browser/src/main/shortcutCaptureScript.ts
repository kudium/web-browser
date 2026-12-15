import {
  capturesShortcutInDOM,
  shortcutActions,
  type ShortcutBindings,
} from '../browser/shortcuts';

const remove = `if(window.kudiumTabShortcutCapture){window.removeEventListener('keydown',window.kudiumTabShortcutCapture,true);delete window.kudiumTabShortcutCapture}`;

export function shortcutCaptureScript(
  shortcuts: ShortcutBindings,
  mac: boolean,
) {
  const navigation = [...shortcuts['next-tab'], ...shortcuts['previous-tab']]
    .map((binding) =>
      binding
        .split('+')
        .map((part) => (part === 'Mod' ? (mac ? 'Meta' : 'Control') : part)),
    )
    .filter(
      (parts) =>
        parts.includes('Control') &&
        !parts.includes('Meta') &&
        !parts.includes('Alt'),
    );
  const features = shortcutActions
    .filter((action) => capturesShortcutInDOM(action.id))
    .flatMap((action) => shortcuts[action.id])
    .map((binding) =>
      binding
        .split('+')
        .map((part) => (part === 'Mod' ? (mac ? 'Meta' : 'Control') : part)),
    );
  return `${remove};
    window.kudiumTabShortcutCapture=(bindings=>event=>{
      if(!event.ctrlKey&&!event.metaKey&&!event.altKey)return;
      if(bindings.some(parts=>parts.includes(event.code)&&parts.includes('Control')===event.ctrlKey&&parts.includes('Meta')===event.metaKey&&parts.includes('Alt')===event.altKey&&parts.includes('Shift')===event.shiftKey)){
        event.preventDefault();event.stopImmediatePropagation();
      }
    })(${JSON.stringify([...navigation, ...features])});
    window.addEventListener('keydown',window.kudiumTabShortcutCapture,true);`;
}
