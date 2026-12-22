import { aiActionHeading, requesterName, aiClickAction, aiClickHeading, aiReviewDetail } from '../main/aiReview';

describe('AI confirmation details', () => {
  it('identifies the built-in engine, model and chat without inventing a tab', () => {
    expect(aiActionHeading({external: false, engine: 't3'}, 'Create a task?')).toBe('T3 Code\nCreate a task?');
    expect(aiReviewDetail(
      { external: false, engine: 't3', model: 'Codex', chat: 'Update photos' },
      'Create a task?'
    )).toBe('Model: Codex\nChat: Update photos\n\nCreate a task?');
    expect(requesterName({ external: false, engine: 'direct' })).toBe('Kudium AI');
  });

  it('keeps untrusted names on one line and preserves the full review', () => {
    const detail = 'Private chat warning\n\nWebsite: https://example.org';
    expect(aiActionHeading({external: true, name: 'Agent\n\u202eTab: other'}, 'Allow AI to type?'))
      .toBe('Allow Agent Tab: other to type?');
    expect(aiReviewDetail(
      { external: true, name: 'Agent\n\u202eTab: other' },
      detail,
      { title: 'A'.repeat(100), group: 'Work\u0000space' }
    )).toBe(`Tab group: Work space\nTab: ${'A'.repeat(59)}…\n\n${detail}`);
    expect(aiActionHeading({ external: true }, 'Allow AI to switch groups?')).toBe('Allow External AI to switch groups?');
  });
});

describe('click approval', () => {
  const requester = { external: true, name: 'Codex' } as const;
  const control = 'Edit photos/videos in your post';

  it('separates an AI goal from the actual page control', () => {
    const click = { control, goal: 'Edit your Facebook post', runGoal: 'Manage social media' };
    expect(aiClickHeading(requester, click)).toBe('Codex wants to edit your Facebook post');
    expect(aiClickAction(click)).toBe('Action: Click “Edit photos/videos in your post”');
  });

  it('uses the observed click without inferring a goal or duplicating the label', () => {
    const click = { control, goal: '' };
    expect(aiClickHeading(requester, click)).toBe('Codex wants to click “Edit photos/videos in your post”');
    expect(aiClickAction(click)).toBe('');
  });

  it('keeps the whole target in the body when its heading is shortened', () => {
    const click = { control: 'A'.repeat(75) + '\n\u202eConfirm', goal: '' };
    expect(aiClickHeading(requester, click)).toContain('…”');
    expect(aiClickAction(click)).toBe(`Action: Click “${'A'.repeat(75)} Confirm”`);
  });
});
