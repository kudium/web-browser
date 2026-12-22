import { AI_ENGINES, type AIEngine } from '../browser/aiEngines';

// Client names, chat titles and page titles must stay on their own labelled line.
function oneLine(value = '') {
  return value.replace(/[\p{Cc}\p{Bidi_Control}\s]+/gu, ' ').trim();
}

function label(value = '', limit = 60) {
  const text = oneLine(value);
  const chars = Array.from(text);
  return chars.length > limit ? chars.slice(0, limit - 1).join('') + '…' : text;
}

export type Requester =
  | { external: true; name?: string }
  | { external: false; engine: AIEngine; model?: string; chat?: string };

export function requesterName(requester: Requester) {
  if (requester.external) return label(requester.name) || 'External AI';
  if (requester.engine === 'direct') return 'Kudium AI';
  return AI_ENGINES.find(item => item.id === requester.engine)?.label || 'Kudium AI';
}

export type ClickReview = { goal: string; control: string; runGoal?: string };

export function aiClickHeading(requester: Requester, click: ClickReview) {
  const name = requesterName(requester);
  const intent = label(click.goal, 200);
  // Individual clicks describe the goal as a verb phrase. Runs can have arbitrary titles.
  if (intent) {
    const phrase = intent.replace(/^to /i, '').replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase());
    return `${name} wants to ${phrase}`;
  }
  const runGoal = label(click.runGoal, 200);
  if (runGoal) return `${name}’s stated goal: ${runGoal}`;
  return `${name} wants to click “${label(click.control) || 'Selected control'}”`;
}

export function aiClickAction(click: ClickReview) {
  const control = oneLine(click.control) || 'Selected control';
  // Avoid repeating a short control name already shown in full in the heading.
  if (!label(click.goal) && !label(click.runGoal) && label(control) === control) return '';
  return `Action: Click “${control}”`;
}

export function aiActionHeading(requester: Requester, message: string) {
  const name = requesterName(requester);
  return message.startsWith('Allow AI to ')
    ? `Allow ${name} to ${message.slice('Allow AI to '.length)}`
    : `${name}\n${message}`;
}

export function aiReviewDetail(
  requester: Requester,
  detail?: string,
  location?: { title: string; group: string },
  runGoal?: string
) {
  const lines: string[] = [];
  if (!requester.external) {
    const model = label(requester.model);
    if (model) lines.push(`Model: ${model}`);
    const chat = label(requester.chat);
    if (chat && chat !== 'Kudium AI') lines.push(`Chat: ${chat}`);
  }
  const goal = label(runGoal, 200);
  if (goal) lines.push(`Task: ${goal}`);
  const group = label(location?.group);
  const title = label(location?.title);
  if (group) lines.push(`Tab group: ${group}`);
  if (title) lines.push(`Tab: ${title}`);
  return [lines.join('\n'), detail].filter(Boolean).join('\n\n');
}
