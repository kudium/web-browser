/** @jest-environment node */
import { hasUploadPermission, rememberUploadPermission, uploadPermissionFolder } from '../main/aiUploadPermission';
import { getSiteSettings, updateSiteSettings } from '../main/siteSettings';
jest.mock('../main/siteSettings', () => ({ getSiteSettings:jest.fn(), updateSiteSettings:jest.fn() }));
const settings = new Map<string, any>();
beforeEach(() => {
  settings.clear();
  (getSiteSettings as jest.Mock).mockImplementation((profile,origin)=>settings.get(`${profile}:${origin}`)||{ permissions:{} });
  (updateSiteSettings as jest.Mock).mockImplementation((profile,origin,patch)=>settings.set(`${profile}:${origin}`,patch));
});
it('remembers only the human-selected folder, profile and destination origin', () => {
  rememberUploadPermission('group','https://kling.ai/app','/project/assets');
  expect(hasUploadPermission('group','https://kling.ai/next','/project/assets')).toBe(true);
  expect(hasUploadPermission('other','https://kling.ai','/project/assets')).toBe(false);
  expect(hasUploadPermission('group','http://kling.ai','/project/assets')).toBe(false);
  expect(hasUploadPermission('group','https://other.ai','/project/assets')).toBe(false);
  expect(hasUploadPermission('group','https://kling.ai','/project/secrets')).toBe(false);
});
it('finds a common folder without granting the filesystem root or sibling prefixes', () => {
  expect(uploadPermissionFolder(['/project/assets/a.png','/project/assets/b.png'])).toBe('/project/assets');
  expect(uploadPermissionFolder(['/project/assets/a.png','/project/other/b.png'])).toBe('/project');
  expect(uploadPermissionFolder(['/a/file','/b/file'])).toBeUndefined();
  expect(uploadPermissionFolder([])).toBeUndefined();
});
