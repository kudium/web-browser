import { parseAISuggestions } from '../browser/aiSuggestions';
import { aiHandoffReason, needsAIPageAttention, withAITabLink } from '../browser/aiHandoff';

it('accepts a concise human action and rejects missing or oversized requests', () => {
  expect(aiHandoffReason('  Complete login  ')).toBe('Complete login');
  [undefined, '', '  ', 42, 'x'.repeat(301)].forEach((reason) => {
    expect(() => aiHandoffReason(reason)).toThrow('human action');
  });
});

it('keeps the exact link visible once and leaves the follow-up block last', () => {
  const url = 'kudium://tab/a?group=g&space=s';
  const link = { url, markdown: '[Open tab](' + url + ')' };
  const text = 'Please review the form.\n\n```kudium-suggestions\n["Next"]\n```';
  const linked = withAITabLink(text, link);
  expect(withAITabLink(linked, link)).toBe(linked);
  expect(parseAISuggestions(linked)).toEqual({
    text: 'Please review the form.\n\n' + link.markdown,
    suggestions: ['Next'],
  });
  expect(withAITabLink(text)).toBe(text);
});

it('recognizes a request for page attention separately from a routine result', () => {
  expect(needsAIPageAttention('The form is ready for your review.')).toBe(true);
  expect(needsAIPageAttention('Please sign in to continue.')).toBe(true);
  expect(needsAIPageAttention('The form has been submitted.')).toBe(false);
});
