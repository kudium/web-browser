import type { Extension } from 'electron';
import { BITWARDEN_EXTENSION } from '../browser/extensionRecommendations';

/** Vendor-supported panel layout, without modifying the package or vault.
 * Match the installed package's layout rather than its release number so a
 * compatible extension update does not silently remove its panel. Installation
 * identity and group access remain enforced by the extension loader and host.
 */
export function extensionPanelDefaults(extension: Extension) {
  if (
    extension.id === BITWARDEN_EXTENSION.id &&
    extension.manifest.permissions?.includes('sidePanel') &&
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
