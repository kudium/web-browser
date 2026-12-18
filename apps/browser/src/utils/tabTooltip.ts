import type { IApp } from '../types';

/** “Atlas Studio · @atlas-studio”: where a tab lives and how AI refers to its group. */
export function tabGroupLabel(tab: Pick<IApp, 'sessionName' | 'sessionSlug'>): string {
  const name = tab.sessionName?.trim();
  const alias = tab.sessionSlug ? `@${tab.sessionSlug}` : '';
  return [name, alias].filter(Boolean).join(' · ');
}

/** Native tooltip text: tab name, its group and AI alias, then optional details. */
export function tabTooltip(
  tab: Pick<IApp, 'sessionName' | 'sessionSlug'>,
  title: string,
  ...details: (string | undefined)[]
): string {
  return [title, tabGroupLabel(tab), ...details].filter(Boolean).join('\n');
}
