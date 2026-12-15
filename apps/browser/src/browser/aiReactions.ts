import type { AIEvent, AIReaction } from './ai';
import type { AIConversationEvent } from './aiConversations';
import { parseAISuggestions } from './aiSuggestions';

export const aiReactionCaption = (reaction: AIReaction) => reaction === 'helpful' ? '👍 Helpful'
  : reaction === 'unhelpful' ? '👎 Missed the mark' : reaction === 'love' ? '❤️ Loved it' : undefined;
export const aiReactionDecisionCaption = (reaction: AIReaction) => reaction === 'helpful' ? '👍 Go ahead'
  : reaction === 'unhelpful' ? '👎 Revise' : undefined;

export function aiReactionProposal(event: AIEvent) {
  if (event.type !== 'message' || event.feedbackId) return false;
  const question = parseAISuggestions(event.text).text.trim().split('\n').at(-1)?.replace(/\*\*/g, '').trim() || '';
  return /^(shall I|should I|may I|can I|would you like me to|do you want me to|are you ready for me to)\b.+\?$/i.test(question) && !/\bor\b/i.test(question);
}

/** Bind a feedback task to a saved response, never arbitrary hidden instructions. */
export function resolveAIReaction(history: AIConversationEvent[], value: unknown) {
  const request = value as { messageId: string; value: AIReaction; decision?: boolean };
  if (!request || typeof request.messageId !== 'string' || !request.messageId || request.messageId.length > 80 ||
    !['helpful','unhelpful','love'].includes(request.value) || (request.decision !== undefined && typeof request.decision !== 'boolean')) throw new Error('Invalid response reaction.');
  const message = history.find(event => event.type === 'message' && event.messageId === request.messageId && event.source !== 'external');
  if (!message || message.type !== 'message') throw new Error('Response is no longer available.');
  if (request.decision && (request.value === 'love' || history.at(-1) !== message || !aiReactionProposal(message))) throw new Error('This proposal is no longer current.');
  return { prompt: aiReactionPrompt(message.text, request.value, request.decision),
    caption: request.decision ? aiReactionDecisionCaption(request.value) : aiReactionCaption(request.value), value: request.value, decision: request.decision === true };
}

/** Only an active, explicit yes/no question offers approval-style labels. */
export function aiReactionDecision(event: AIEvent, waitingId?: string) {
  if (!waitingId || event.feedbackId !== waitingId) return false;
  const yes = /^(yes(?:[, ]+(?:please|continue|proceed))?|go ahead|continue|proceed|approve|do it)$/i;
  const no = /^(no(?:[, ]+(?:thanks|not yet))?|revise|cancel|stop|not yet|change direction)$/i;
  if (event.suggestions?.length) return event.suggestions.length === 2 &&
    event.suggestions.some(value => yes.test(value.trim())) && event.suggestions.some(value => no.test(value.trim()));
  const question = event.text.split('\n')[0].trim();
  return /^(shall|should|may|can|would|do|are)\b.+\?$/i.test(question) && !/\bor\b/i.test(question);
}

export function aiReactionPrompt(text: string, reaction: AIReaction, decision = false) {
  const feedback = decision ? aiReactionDecisionAnswer(reaction) : {
    helpful: 'I found this response helpful. Please acknowledge briefly.',
    unhelpful: 'This response missed the mark. Please offer a better answer to my original request.',
    love: 'I loved this response. Please acknowledge briefly.',
  }[reaction];
  const quoted = JSON.stringify(text.replace(/\s+/g, ' ').slice(0, 300)).replace(/`/g, '\\u0060');
  return `${feedback}\n\nEarlier AI response (quoted context):\n\`\`\`text\n${quoted}\n\`\`\``;
}

export const aiReactionDecisionAnswer = (reaction: AIReaction) => reaction === 'helpful'
  ? 'Go ahead with the proposed next step.'
  : 'Please revise the proposed next step and show me the updated plan before proceeding.';
