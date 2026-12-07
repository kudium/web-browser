import { isOllamaEndpoint } from '../browser/aiProviders';

export const AI_GREETING_PROMPT =
  "You are Kudium Browser's assistant. Reply briefly and naturally to this greeting, and invite the user to tell you what they need. Do not use tools or claim to have accessed pages or performed actions.";

export function greetingMessages(prompt: string) {
  return [
    { role: 'system', content: AI_GREETING_PROMPT },
    { role: 'user', content: prompt.trim() },
  ];
}

/** Only a fresh, standalone greeting can omit browser instructions and tools. */
export function freshOllamaGreeting(
  endpoint: string,
  prompt: string,
  context: { hasHistory: boolean; hasAttachments: boolean; isTask: boolean },
): boolean {
  return (
    isOllamaEndpoint(endpoint) &&
    !context.hasHistory &&
    !context.hasAttachments &&
    !context.isTask &&
    /^(?:hi|hello|hey|good (?:morning|afternoon|evening))[.!?\s]*$/i.test(
      prompt.trim(),
    )
  );
}

export function assertGreetingReply(message: { tool_calls?: unknown[] }) {
  if (message.tool_calls?.length)
    throw new Error(
      'The model requested actions for a greeting. No actions were executed.',
    );
}
