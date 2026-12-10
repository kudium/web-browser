export const AI_RICH_DISCOVERY_HINT =
  'Optional rich chat: load chat_ui or read_chat_ui before writing OpenUI. Use its exact component signatures in your response, never guessed components. Ordinary answers stay Markdown. ';

export type AIRichPart =
  | { type: 'markdown'; text: string }
  | { type: 'openui'; source: string; closed: boolean };

/** Recognize real Markdown fences, including streaming, without interpreting code examples. */
export function splitAIRichResponse(
  text: string,
  streaming = false,
): AIRichPart[] {
  const parts: AIRichPart[] = [];
  const fences = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/gm;
  let offset = 0;
  let count = 0;
  let opening: RegExpExecArray | null;
  while ((opening = fences.exec(text))) {
    const marker = opening[1];
    const language = opening[2].trim().toLowerCase();
    const closePattern = new RegExp(
      `^ {0,3}${marker[0]}{${marker.length},}[ \\t\\r]*$`,
      'gm',
    );
    closePattern.lastIndex = fences.lastIndex;
    const closing = closePattern.exec(text);
    const pendingLanguage =
      streaming &&
      !closing &&
      fences.lastIndex === text.length &&
      language.length >= 4 &&
      'openui-lang'.startsWith(language);
    if (
      (!['openui', 'openui-lang'].includes(language) && !pendingLanguage) ||
      ++count > 3
    ) {
      if (!closing) break;
      fences.lastIndex = closePattern.lastIndex;
      continue;
    }
    if (opening.index > offset)
      parts.push({ type: 'markdown', text: text.slice(offset, opening.index) });
    const start = fences.lastIndex + (text[fences.lastIndex] === '\n' ? 1 : 0);
    parts.push({
      type: 'openui',
      source: text.slice(start, closing?.index ?? text.length),
      closed: !!closing,
    });
    offset = closing ? closePattern.lastIndex : text.length;
    fences.lastIndex = offset;
    if (!closing) break;
  }
  if (offset < text.length)
    parts.push({ type: 'markdown', text: text.slice(offset) });
  return parts.length ? parts : [{ type: 'markdown', text }];
}
