import {
  T3_FULL_ACCESS_CHOICE,
  automaticT3Decision,
  isKudiumToolApproval,
  t3SessionAllow,
} from '../browser/aiT3Approvals';

const options = [
  { decision: 'cancel', label: 'Cancel' },
  { decision: 'decline', label: 'Decline' },
  { decision: 'acceptForSession', label: 'Always allow this session' },
  { decision: 'acceptAlways', label: 'Always allow' },
];
const approval = (prompt: string) => ({ type: 'approval' as const, prompt, options });

test('chooses the session-only allow, never the permanent one', () => {
  expect(t3SessionAllow(options)?.decision).toBe('acceptForSession');
  expect(t3SessionAllow([{ decision: 'a', label: 'Always allow' }, { decision: 'b', label: 'Allow' }])?.decision).toBe('b');
  expect(t3SessionAllow([{ decision: 'a', label: 'Always allow' }])).toBeUndefined();
});

test("Kudium's own tools are answered without a second prompt", () => {
  for (const server of ['kudium-browser', 'kudiumbrowser', 'kudium-chat'])
    expect(automaticT3Decision(approval(`Allow the ${server} MCP server to run tool "close_tab"?`), false)).toBe('acceptForSession');
  expect(isKudiumToolApproval('Allow the kudium-browser MCP server to run tool "not_a_kudium_tool"?')).toBe(false);
  expect(automaticT3Decision(approval('Allow the github MCP server to run tool "close_tab"?'), false)).toBeUndefined();
  expect(automaticT3Decision(approval('Run `rm -rf build`?'), false)).toBeUndefined();
});

test('Full access for this task answers the remaining approvals, not questions', () => {
  expect(automaticT3Decision(approval('Run `npm test`?'), true)).toBe('acceptForSession');
  expect(automaticT3Decision({ type: 'question', prompt: 'Which file?', options }, true)).toBeUndefined();
  expect(automaticT3Decision({ type: 'approval', prompt: 'Run?', options: [{ decision: 'x', label: 'Decline' }] }, true)).toBeUndefined();
  expect(T3_FULL_ACCESS_CHOICE).toBe('Full access for this task');
});

describe('Allow and use Full access on action reviews', () => {
  const { aiFullAccessReviewOffered } = require('../browser/aiPermissions');
  const base = { mode: 'standard', buttons: ['Cancel', 'Allow action'], tool: 'click' };
  test('offered when Full access would stop the prompt', () => {
    expect(aiFullAccessReviewOffered(base)).toBe(true);
    expect(aiFullAccessReviewOffered({ ...base, mode: 'ask' })).toBe(true);
  });
  test('not offered when already Full, or a client or relay limit is lower', () => {
    expect(aiFullAccessReviewOffered({ ...base, mode: 'full' })).toBe(false);
    expect(aiFullAccessReviewOffered({ ...base, clientCeiling: 'standard' })).toBe(false);
    expect(aiFullAccessReviewOffered({ ...base, relayCeiling: 'ask' })).toBe(false);
    expect(aiFullAccessReviewOffered({ ...base, clientCeiling: 'full' })).toBe(true);
  });
  test('not offered for reviews that still ask in Full access', () => {
    expect(aiFullAccessReviewOffered({ ...base, hardFloor: true })).toBe(false);
    expect(aiFullAccessReviewOffered({ ...base, scopeReview: true })).toBe(false);
    expect(aiFullAccessReviewOffered({ ...base, buttons: ['OK'] })).toBe(false);
  });
});
