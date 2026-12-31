import { BrowserWindow, clipboard } from 'electron';
import { parseCollectionReference, parseTabReference } from '../browser/tabReferences';
import { showCopyForAIToast } from './appToast';
import { isPrivateSession } from './privateSessions';

// The web page can own focus while a native sidebar menu is open.
export function copyForAI(owner: BrowserWindow, reference: unknown) {
  if (
    isPrivateSession(owner.webContents.session) ||
    typeof reference !== 'string' ||
    (!parseTabReference(reference) && !parseCollectionReference(reference))
  )
    throw new Error('Invalid or unavailable AI link.');
  clipboard.writeText(reference);
  // Failure to show feedback must not turn a successful write into an error.
  void showCopyForAIToast(owner).catch(() => {});
}
