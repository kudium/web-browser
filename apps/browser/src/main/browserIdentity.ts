/** Use the installed Chromium engine as the shared app and session default. */
export const browserUserAgent = (userAgent: string): string =>
  userAgent.replace(/ (?:touch-?box|kudium-?browser|Kudium Browser|Electron)\/\S+/gi, '');

// Google Accounts selects WebLiteSignIn from the actual Electron token.
// Scope this to the exact HTTPS origin, never the whole login profile.
export function websiteUserAgent(
  chromium: string,
  destination: string,
  electron = process.versions.electron
) {
  if (!electron || !/^https:\/\/accounts\.google\.com(?::443)?(?:[/?#]|$)/i.test(destination))
    return chromium;
  return chromium.replace(/ Chrome\/\S+/, token => `${token} Electron/${electron}`);
}
