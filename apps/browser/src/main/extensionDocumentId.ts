export function extensionDocumentId(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (
      url.protocol === 'chrome-extension:' &&
      /^[a-p]{32}$/.test(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.port
    )
      return url.hostname;
  } catch {
    /* Other tab URL policies handle malformed addresses. */
  }
  return undefined;
}
