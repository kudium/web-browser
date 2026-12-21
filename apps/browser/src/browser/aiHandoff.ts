import { parseAISuggestions } from './aiSuggestions';

export function aiHandoffReason(reason: unknown) {
  if (
    typeof reason !== 'string' ||
    !reason.trim() ||
    reason.trim().length > 300
  )
    throw new Error('Explain the required human action in 1–300 characters.');
  return reason.trim();
}

/** Keep the browser-owned action visible above optional follow-up metadata. */
export function withAITabLink(
  text: string,
  link?: { url: string; markdown: string }
) {
  if (!link) return text;
  const body = parseAISuggestions(text).text;
  if (body.replace(/&amp;/g, '&').includes(`](${link.url})`)) return text;
  return `${body.trimEnd()}\n\n${link.markdown}${text.slice(body.length)}`;
}

export function needsAIPageAttention(text: string) {
  // Providers can finish with a request in ordinary prose instead of hand_off.
  const request = /\b(?:please|you (?:can|must|need to|should)|ready (?:to|for)|waiting for|needs? (?:you|your))\b/i;
  const action = /\b(?:review|confirm|approve|submit|send|complete|verify|verification|finish|sign|log|login|enter|select|choose|click|tap|pay|authorize|check|continue|code)\b/i;
  return (
    /\b(?:captcha|human verification|action required|your (?:turn|input|approval|attention)|awaiting approval)\b/i.test(text) ||
    /(?:^|[.!?]\s+)(?:review|confirm|submit|verify|sign in|log in|click|enter the code)\b/im.test(text) ||
    text.split(/[.!?\n]/).some(sentence => request.test(sentence) && action.test(sentence))
  );
}
