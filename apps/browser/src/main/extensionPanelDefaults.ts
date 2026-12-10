import type { Extension } from 'electron';
import { BITWARDEN_EXTENSION } from '../browser/extensionRecommendations';

/** Reviewed vendor-supported panel mode, without modifying the package or vault. */
export function extensionPanelDefaults(extension: Extension) {
  if (
    extension.id === BITWARDEN_EXTENSION.id &&
    extension.manifest.version === '2026.11.0' &&
    extension.manifest.side_panel?.default_path === 'sidepanel-disabled.html' &&
    extension.manifest.action?.default_popup === 'popup/index.html'
  )
    return {
      path: 'popup/index.html?uilocation=sidebar',
      openOnAction: true,
    };
  return {
    path: extension.manifest.side_panel?.default_path,
    openOnAction: false,
  };
}
