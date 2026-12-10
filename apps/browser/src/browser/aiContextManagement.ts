export const aiContextManagement = (
  _endpoint: string,
  preference?: unknown
): boolean =>
  typeof preference === 'boolean' ? preference : true;
export const aiContextModelKey = (endpoint: string, model: string) =>
  JSON.stringify([endpoint.replace(/\/$/, ''), model]);
