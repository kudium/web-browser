import { BrowserWindow, type WebContents } from 'electron';
import { showAppToast } from '../appToast';

/** Only successful saves and confirmed unchanged data notify. Never include saved values or account names. */
export function notifyAutofillSaved(
  page: WebContents,
  result: { saved?: boolean; updated?: boolean; unchanged?: boolean },
  kind: 'login' | 'field' | 'form' | 'password',
) {
  if (!result.saved || page.isDestroyed()) return;
  const owner = BrowserWindow.fromWebContents(page);
  if (!owner || owner.isDestroyed()) return;
  const message = result.unchanged ? 'This data is already saved.' : result.updated
    ? kind === 'login' ? 'Website login updated.' : 'Website data updated.'
    : {
      login: 'Login saved for this website.',
      field: 'Input saved for this website.',
      form: 'Form values saved for this website.',
      password: 'Password saved.',
    }[kind];
  void showAppToast(owner, {
    id: `autofill-save-${page.id}`,
    title: 'Personal Data',
    message,
    type: 'success',
  }).catch(() => {});
}
