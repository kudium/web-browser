/** Shared production badge styles for HTML panels and native-page overlays. */
export const shortcutHintBadgeStyles = `
.shortcut-hint-badge { position:absolute; box-sizing:border-box; min-width:19px; height:14px; padding:0 2px; display:flex; align-items:center; justify-content:center; border:1px solid #c9c9ce; border-radius:4px; background:#fafafa; color:#303034; box-shadow:0 1px 2px #00000012; font:600 10px/12px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; white-space:nowrap; pointer-events:none; }
.shortcut-hint-badge[hidden] { display:none; }
.shortcut-hint-badge[data-dark=true] { border-color:#55555a; background:#2b2b30; color:#f1f1f3; box-shadow:0 1px 2px #00000030; }
.shortcut-hint-badge[data-disabled=true] { opacity:.55; }
@media (forced-colors:active) { .shortcut-hint-badge { border-color:CanvasText; background:Canvas; color:CanvasText; box-shadow:none; } }
`;
