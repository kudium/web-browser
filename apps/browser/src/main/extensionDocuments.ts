import type { Session } from 'electron';
import { extensionPanelURL } from './extensionSidePanels';

import { extensionDocumentId } from './extensionDocumentId';
export { extensionDocumentId };

/** Restored extension tabs must resolve in their group's loaded extension session. */
export function assertExtensionDocument(value: string, session: Session) {
  const id = extensionDocumentId(value);
  if (!id) throw new Error('Invalid extension page address');
  const extension = session.extensions.getExtension(id);
  if (!extension) throw new Error('Extension is unavailable in this group');
  extensionPanelURL(extension, value);
}
