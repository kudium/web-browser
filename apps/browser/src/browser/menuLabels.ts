/**
 * Title case for native actions; descriptions and user names retain their own
 * case.
 */
export const nativeMenuLabels = {
  renameGroup: 'Rename Group',
  reloadPage: 'Reload Page',
  newTabInThisGroup: 'New Tab in This Group',
  openInANewGroup: 'Open in a New Group',
  duplicateInNewGroup: 'Duplicate in New Group',
  pinGroup: 'Pin Group',
  unpinGroup: 'Unpin Group',
  removeFavorite: 'Remove Favorite',
  addToFavorites: 'Add to Favorites',
  moveToSpace: 'Move to Space',
  moveToFolder: 'Move to Collection',
  noFolder: 'No Collection',
  archiveAllTabs: 'Archive All Tabs',
  openOnLeft: 'Open on Left',
  openOnRight: 'Open on Right',
  groupSettings: 'Group Settings…',
  exportGroup: 'Export Group…',
  closeGroup: 'Unload Group',
  setCurrentPageAsHome: 'Set Current Page as Home',
  removeGroup: 'Remove Group…',
  moveTabToGroup: 'Move to Group…',
  copyTabToGroup: 'Copy to Group…',
  moveTabToANewGroup: 'Move to New Group',
  renameTab: 'Rename',
  useWebsiteTitle: 'Use Website Title',
  duplicateTab: 'Duplicate',
  closeTab: 'Close',
  renameFolder: 'Rename Collection',
  removeFolder: 'Remove Collection',
  resetPermissions: 'Reset Permissions',
  reloadToApplyPermissionChanges: 'Reload to Apply Permission Changes',
  unmuteSite: 'Unmute Site',
  muteSite: 'Mute Site',
  clearSessionSiteData: 'Clear This Group’s Site Data…',
  findInPage: 'Find in Page',
  zoomIn: 'Zoom In',
  zoomOut: 'Zoom Out',
  actualSize: 'Actual Size',
  showInFolder: 'Show in Folder',
  openStoreForGroup: 'Open Store for Group',
  checkForExtensionUpdates: 'Check for Extension Updates',
  allGroupsIncludingNewGroups: 'All Groups (including New Groups)',
  groupAccess: 'Group Access',
  removeExtension: 'Remove Extension',
  inspectElement: 'Inspect Element',
  saveLinkAs: 'Save Link As…',
  copyLinkAddress: 'Copy Link Address',
  saveImageAs: 'Save Image As…',
  copyImage: 'Copy Image',
  copyImageAddress: 'Copy Image Address',
  savePageAs: 'Save Page As…',
  print: 'Print…',
  inspect: 'Inspect',
  pasteAndMatchStyle: 'Paste and Match Style',
  selectAll: 'Select All',
  addToDictionary: 'Add to Dictionary',
} as const;

export const openQuickTargetLabel = (target: string) =>
  `Open ${target[0].toUpperCase()}${target.slice(1)} in Quick Tab`;
export const openTargetLabel = (target: string, newSession: boolean) =>
  `Open ${target[0].toUpperCase()}${target.slice(1)} in New ${
    newSession ? 'Group' : 'Tab'
  }`;
