export type AIEngine = 'direct' | 'opencode' | 't3';
export const AI_ENGINES = [
  { id: 'direct', label: 'Direct API' },
  { id: 'opencode', label: 'OpenCode' },
  { id: 't3', label: 'T3 Code' },
];
export const aiEngine = (value: unknown): AIEngine =>
  value === 'opencode' || value === 't3' ? value : 'direct';
export function openCodeModel(value: string, engine = 'OpenCode') {
  const separator = value.indexOf('/');
  if (separator < 1 || separator === value.length - 1 || value.length > 240)
    throw new Error(`Choose a ${engine} provider and model.`);
  return {
    providerID: value.slice(0, separator),
    modelID: value.slice(separator + 1),
  };
}

/** Main-process resolved, authorized project. A renderer never supplies its path. */
export const browserWorkspaceId = 'kudium:browser';
export type AIEngineProject = {
  managed?: boolean;
  groupId: string;
  root: string;
  name: string;
};
export function engineWorkspaceMismatch(
  binding: AIEngineProject | undefined,
  groupId: string | null,
  project: { path: string; managed?: boolean } | null | undefined,
) {
  if (!binding) return false;
  if (binding.groupId !== (groupId ?? browserWorkspaceId)) return true;
  return binding.managed
    ? !!project && !project.managed
    : binding.root !== project?.path;
}
export function sameAIEngineProject(a: AIEngineProject, b: AIEngineProject) {
  return a.groupId === b.groupId && a.root === b.root;
}
export function bindAIEngineProject(
  previous: AIEngineProject | undefined,
  next: AIEngineProject,
) {
  if (previous && !sameAIEngineProject(previous, next))
    throw new Error(
      `This chat belongs to ${previous.name}. Select its original group and folder, or start a new chat for this project.`,
    );
  return previous || next;
}

export function aiProjectSetupError(text: string) {
  return /^This older T3 chat has no private browser project directory\.|^(?:Link a project folder|Choose a group and link a project folder)/.test(
    text,
  );
}
