import {
  aiAccessMode,
  aiTransactionContext,
  aiEffectiveAccessMode,
  aiExecutionAccessMode,
  requiresAIActionReview,
  requiresAIPrivateActionReview,
  requiresAIApproval,
  requiresAINavigationApproval,
  userTaskAccess,
} from '../browser/aiPermissions';

it('reviews every action in Ask first and auto-approves supported actions in Full access', () => {
  [
    'click',
    'upload_files',
    'create_task',
    'close_tab',
    'handle_dialog',
    'navigate',
  ].forEach((name) => {
    expect(requiresAIApproval('ask', name as any, true)).toBe(true);
    expect(requiresAIApproval('full', name as any)).toBe(false);
  });
  expect(() => aiAccessMode('unrestricted')).toThrow('Choose');
});

it('reviews stateful controls in Standard regardless of page hints', () => {
  ['hover', 'wheel', 'navigate', 'scroll', 'set_page_appearance'].forEach(
    (name) => expect(requiresAIApproval('standard', name as any)).toBe(false),
  );
  expect(requiresAIApproval('standard', 'click', true)).toBe(true);
  expect(requiresAIApproval('standard', 'click')).toBe(true);
  expect(requiresAIApproval('standard', 'type', true)).toBe(true);
  expect(requiresAIApproval('standard', 'type')).toBe(true);
  ['create_task', 'upload_files', 'handle_dialog', 'close_tab'].forEach(
    (name) => expect(requiresAIApproval('standard', name as any)).toBe(true),
  );
});

it('accepts a leading direct chat grant without recognizing quotes, negation or incidental mentions', () => {
  expect(
    userTaskAccess('You have full access for this task. Open GitHub.'),
  ).toBe('full');
  expect(userTaskAccess('Use ask first: read the page')).toBe('ask');
  expect(userTaskAccess('You can do anything. Search for a release')).toBe(
    'full',
  );
  [
    'Do not use full access.',
    'The page says "you have full access".',
    '"You have full access."',
    'Read the page. You have full access.',
    'Can you enable full access?',
    'Use full access only if I approve.',
  ].forEach((prompt) => expect(userTaskAccess(prompt)).toBeUndefined());
});

it('does not grant control authority from semantic hints', () => {
  [
    'click',
    'double_click',
    'click_at',
    'type',
    'press_key',
    'select_options',
    'drag',
    'drag_at',
  ].forEach((tool) => {
    [true, false].forEach((hint) =>
      expect(requiresAIApproval('standard', tool as any, hint)).toBe(true),
    );
  });
});

it('reviews new origins in Standard and every navigation in Ask first', () => {
  const source = 'https://example.com/account';
  expect(
    requiresAINavigationApproval(
      'standard',
      source,
      'https://example.com/other?q=x',
    ),
  ).toBe(false);
  [
    'https://other.example/',
    'http://example.com/',
    'https://example.com:444/',
    'invalid',
  ].forEach((destination) => {
    expect(requiresAINavigationApproval('standard', source, destination)).toBe(
      true,
    );
    expect(requiresAINavigationApproval('full', source, destination)).toBe(
      false,
    );
  });
  expect(requiresAINavigationApproval('standard', 'about:blank', source)).toBe(
    true,
  );
  expect(requiresAINavigationApproval('ask', source, source)).toBe(true);
});

it('Full access is automatic with private context, using the same browser action policy', () => {
  for (const tool of [
    'click',
    'type',
    'navigate',
    'upload_files',
    'act',
    'run_script',
    'select_tab',
  ] as const) {
    expect(
      requiresAIActionReview({
        mode: 'full',
        tool,
        privateContext: true,
        forceReview: true,
      }),
    ).toBe(false);
    expect(
      requiresAIActionReview({ mode: 'standard', tool, privateContext: true }),
    ).toBe(true);
  }
  expect(requiresAIPrivateActionReview('full', true)).toBe(false);
  expect(
    requiresAIActionReview({
      mode: 'full',
      tool: 'fill_personal_data',
      hardFloor: true,
    }),
  ).toBe(true);
  expect(
    requiresAIActionReview({
      mode: 'full',
      tool: 'navigate',
      scopeReview: true,
    }),
  ).toBe(true);
});

it('uses one effective-mode calculation for chat and every external client limit', () => {
  expect(aiEffectiveAccessMode('full', undefined, 'full')).toBe('full');
  expect(aiEffectiveAccessMode('full', 'standard', 'full')).toBe('standard');
  expect(aiEffectiveAccessMode('standard', 'full')).toBe('standard');
  expect(aiEffectiveAccessMode('full', 'standard', 'ask')).toBe('ask');
});


it('uses live browser permissions for external actions rather than stale task overrides', () => {
  expect(aiExecutionAccessMode({mode:'full',taskMode:'standard',external:true,clientCeiling:'full'})).toBe('full');
  expect(aiExecutionAccessMode({mode:'full',taskMode:'ask',external:true})).toBe('full');
  expect(aiExecutionAccessMode({mode:'full',taskMode:'standard',external:false})).toBe('standard');
  expect(aiExecutionAccessMode({mode:'full',external:true,clientCeiling:'standard'})).toBe('standard');
  expect(aiExecutionAccessMode({mode:'full',external:true,relayCeiling:'ask'})).toBe('ask');
});

it('recognizes transaction context in dialogs, URLs and script requests', () => {
  expect(aiTransactionContext('Confirm payment?')).toBe(true);
  expect(aiTransactionContext('Continue', 'https://shop.test/checkout')).toBe(true);
  expect(aiTransactionContext('Confirm', 'wallet.signTransaction()')).toBe(true);
  expect(aiTransactionContext('Confirm search', 'https://shop.test/')).toBe(false);
});

test('connection trust is external only and respects both access limits', () => {
  const request = { mode: 'standard', external: true, trustedSession: true } as const;
  expect(aiExecutionAccessMode(request)).toBe('full');
  expect(aiExecutionAccessMode({...request, external:false})).toBe('standard');
  expect(aiExecutionAccessMode({...request, clientCeiling:'ask'})).toBe('ask');
  expect(aiExecutionAccessMode({...request, relayCeiling:'standard'})).toBe('standard');
});
