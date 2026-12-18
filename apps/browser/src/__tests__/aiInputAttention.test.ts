/** @jest-environment node */
import { ActivityStore } from '../main/activityStore';
import { AIInputAttention } from '../main/aiInputAttention';
import { isRetiredAIActivity, type BrowserActivity } from '../browser/activity';

it('alerts once per question, names it, and removes the alert once answered or cancelled', () => {
  let saved: BrowserActivity[] = [];
  const created = jest.fn();
  const store = new ActivityStore({
    load: () => saved,
    save: (entries) => {
      saved = entries;
    },
    created,
  });
  const attention = new AIInputAttention(() => store);
  attention.begin('first', 'Which size should I order?', { groupId: 'group-a', scope: 'group-a' });
  attention.begin('first', 'Which size should I order?', { groupId: 'group-a', scope: 'group-a' });
  expect(created).toHaveBeenCalledTimes(1);
  expect(store.list()[0]).toMatchObject({
    source: 'ai',
    groupId: 'group-a',
    asRead: false,
    title: 'AI is waiting for your answer',
    message: 'Which size should I order?\nAnswer it in Chat to continue.',
  });
  attention.finish('stale');
  expect(store.list()).toHaveLength(1);
  attention.finish('first');
  expect(store.list()).toHaveLength(0);
  attention.begin('second', '', {});
  expect(store.list()[0].message).toContain('The assistant asked a question.');
  attention.finish('second');
  expect(store.list()).toHaveLength(0);
});

it('keeps feedback usable when activity storage cannot create or remove an alert', () => {
  const fail = jest.fn(() => {
    throw new Error('Storage unavailable');
  });
  const attention = new AIInputAttention(() => ({ create: fail, delete: fail }));
  expect(() => attention.begin('one', 'Question', {})).not.toThrow();
  expect(() => attention.finish('one')).not.toThrow();
});

it('retires only the automatic entries that told people nothing new', () => {
  const base = { source: 'ai' as const, asRead: false };
  expect(isRetiredAIActivity({ ...base, title: 'AI steps: Fill the form', message: 'Completed · 4 steps · 812 ms\n1. click' })).toBe(true);
  expect(isRetiredAIActivity({ ...base, title: 'Claude script', message: 'Stopped: timed out · 2 steps\n1. navigate' })).toBe(true);
  expect(isRetiredAIActivity({ ...base, title: 'AI needs your reply', asRead: true })).toBe(true);
  expect(isRetiredAIActivity({ ...base, title: 'AI needs your reply' })).toBe(false);
  expect(isRetiredAIActivity({ ...base, title: 'Flight to Lisbon booked', message: 'Completed · 2 steps' , url: 'https://example.com' })).toBe(false);
  expect(isRetiredAIActivity({ ...base, title: 'Research notes', message: 'A note is ready to review.', noteId: 'n' })).toBe(false);
  expect(isRetiredAIActivity({ source: 'hook', asRead: false, title: 'AI steps: x', message: 'Completed · 1 step' })).toBe(false);
});
