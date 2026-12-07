import type { IApp } from '../types';

export const BITWARDEN_EXTENSION = {
  id: 'nngceckbapebfimnlniiiahkandclblb',
  name: 'Bitwarden',
  url: 'https://chromewebstore.google.com/detail/bitwarden-password-manager/nngceckbapebfimnlniiiahkandclblb',
};

/** Reuse the existing store tab and installation scope, including native review. */
export function extensionStoreTab(
  existing: IApp | undefined,
  profileId?: string,
  destination?: string,
): IApp {
  if (destination && destination !== BITWARDEN_EXTENSION.url)
    throw new Error('Unknown extension recommendation');
  const tab = existing || {
    id: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    name: 'Chrome Web Store',
    sessionName: 'Chrome Web Store',
    url: 'https://chromewebstore.google.com/',
    icon: '',
  };
  return {
    ...tab,
    archived: false,
    extensionInstallTarget: profileId,
    ...(destination ? { url: destination, name: BITWARDEN_EXTENSION.name } : {}),
  };
}
