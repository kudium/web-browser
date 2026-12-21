export type WorkspaceOptions = {
  retentionDays: 1 | 7 | 30;
  groupAccess: 'ask' | 'off';
};
export type WorkspaceAction =
  'get' | 'measure' | 'open' | 'clear' | Partial<WorkspaceOptions>;
export type WorkspaceInfo = WorkspaceOptions & {
  path: string;
  usage?: { name: string; bytes: number }[];
};
