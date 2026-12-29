import { windowWorkspace } from './windowWorkspace';

const PINS_KEY = 'kudiumbrowser-ai-page-notePins';

/** Pinned notes, or undefined when they cannot be read reliably. */
function pinnedNotes(): string[] | undefined {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(PINS_KEY) ?? '[]');
    return Array.isArray(saved) && saved.every((id) => typeof id === 'string')
      ? saved
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Pins live in this renderer, so it starts the cleanup; the main process
 * decides what is old. Without reliable pins nothing is deleted. Private
 * windows have separate storage and would not see the pins at all.
 */
export async function clearUnusedNotes(previewDays?: number): Promise<number> {
  const state = windowWorkspace.state();
  const keep = pinnedNotes();
  if (!keep || state?.private || state?.kind === 'temporary') return 0;
  const count: unknown = await window.electron.passwordManager({
    action: 'notePrune',
    keep,
    previewDays,
  });
  return typeof count === 'number' ? count : 0;
}
