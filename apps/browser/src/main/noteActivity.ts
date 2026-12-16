import type { VaultItem } from '../browser/passwordManager';
import type { BrowserActivity } from '../browser/activity';
import { passwordVault } from './passwordManager';
import { browserActivity } from './activity';
import { splitNote } from '../browser/noteDocument';

/** Written checkboxes become tasks; tasks the text leaves out are kept. */
export function withDocumentTasks(note: VaultItem): VaultItem {
  const known = note.todo?.items || [];
  const parts = splitNote(note.notes || '', known);
  const kept = known.filter(
    (task) => !parts.items.some((item) => item.id === task.id),
  );
  const items = [...parts.items, ...kept];
  if (!note.todo && !items.length) return note;
  return { ...note, notes: parts.notes, todo: { ...note.todo, items } };
}

export function saveNoteWithActivity(
  note: VaultItem,
  scope: string | undefined,
  context: Pick<BrowserActivity, 'source' | 'groupId' | 'trigger'>,
  url?: string
) {
  const recordId = passwordVault().save(
    { ...withDocumentTasks(note), asRead: false },
    scope,
  );
  // Persist the note first: a timeline failure must never lose the user's note.
  let activityId: string | undefined;
  try {
    activityId = browserActivity().create(
      {
        title: note.title,
        message: 'A note is ready to review.',
        noteId: recordId,
        url,
      },
      { ...context, scope }
    ).id;
  } catch {
    /* The saved note remains available through its own unread badge. */
  }
  return {
    recordId,
    title: note.title,
    asRead: false,
    deepLink: `#kudiumbrowser-note-${recordId}`,
    activityId,
    ...(activityId
      ? {}
      : {
          warning:
            'Note saved, but the activity notification could not be recorded.',
        }),
  };
}
