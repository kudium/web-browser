/** Reuse edits the draft, never starts a request or changes its scope. */
export function aiMessageDraft(draft: string, message: string, reply: boolean) {
  if (reply) {
    const quote = message.split('\n').map(line => `> ${line}`).join('\n');
    const text = `${quote}\n\n${draft}`;
    return {text,selectionStart:text.length,selectionEnd:text.length};
  }
  const prefix = draft.trim() ? `${draft}\n\n` : '';
  return {text:`${prefix}${message}`,selectionStart:prefix.length,selectionEnd:prefix.length+message.length};
}
