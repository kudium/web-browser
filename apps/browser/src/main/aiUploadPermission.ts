import path from 'path';
import { createHash } from 'crypto';
import { getSiteSettings, updateSiteSettings } from './siteSettings';

/** Paths have already been canonicalized by prepareAIUpload. Never grant /. */
export function uploadPermissionFolder(files: string[], directory?: string) {
  let folder = directory || (files[0] && path.dirname(files[0]));
  if (!folder || !path.isAbsolute(folder)) return undefined;
  while (files.some((file) => {
    const relative = path.relative(folder!, file);
    return relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  })) {
    const parent = path.dirname(folder);
    if (parent === folder) return undefined;
    folder = parent;
  }
  return folder === path.parse(folder).root ? undefined : folder;
}
function permissionKey(folder: string) {
  return `ai-upload-folder:${createHash('sha256').update(folder).digest('hex')}`;
}
export function hasUploadPermission(profile: string, destination: string, folder?: string) {
  if (!folder) return false;
  const url = new URL(destination);
  if (!['http:', 'https:'].includes(url.protocol)) return false;
  const choice = getSiteSettings(profile, url.origin).permissions[permissionKey(folder)];
  if (choice === 'block') throw new Error('AI uploads from this folder are blocked for this website.');
  return choice === 'allow';
}
export function rememberUploadPermission(profile: string, destination: string, folder: string) {
  const origin = new URL(destination).origin;
  const site = getSiteSettings(profile, origin);
  updateSiteSettings(profile, origin, {
    permissions: { ...site.permissions, [permissionKey(folder)]: 'allow' },
  });
}
