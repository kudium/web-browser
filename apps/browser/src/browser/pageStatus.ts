/** The page only works over HTTP and the user asked to choose first. */
export const INSECURE_PAGE = -20001;
/** Chromium's certificate errors (ERR_CERT_*). */
export const isCertificateFailure = (code?: number) => code !== undefined && code <= -200 && code >= -299;
export function pageFailure(code?: number) {
  if (code === INSECURE_PAGE)
    return {
      title: 'This page isn’t secure',
      description:
        'It doesn’t offer an encrypted connection. Others on the network could see or change what you send and receive.',
    };
  if (code === -3)
    return {
      title: 'Loading was stopped',
      description: 'Try again when you’re ready.',
    };
  if (code === -10000)
    return {
      title: 'This page stopped responding',
      description: 'Reload the page to continue.',
    };
  if (code === -106)
    return {
      title: 'You’re offline',
      description: 'Check your internet connection, then try again.',
    };
  if (code === -105)
    return {
      title: 'This website can’t be found',
      description: 'Check the address or try again later.',
    };
  if (code === -7 || code === -118)
    return {
      title: 'This website took too long to respond',
      description: 'The server may be busy. Try again in a moment.',
    };
  if (isCertificateFailure(code))
    return {
      title: 'This connection isn’t private',
      description:
        'The website’s security certificate could not be verified. Someone on the network may be pretending to be this site to steal passwords or other information.',
    };
  return {
    title: 'This website is unavailable',
    description: 'Check your connection or try again in a moment.',
  };
}
