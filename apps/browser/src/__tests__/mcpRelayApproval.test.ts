/** @jest-environment node */
import { approveMCPRelayConsent } from '../main/mcpRelayApproval';
import { showBrowserDialog } from '../main/dialogs';
import { focusMCPApproval } from '../main/mcpApproval';
import {
  aiExecutionAccessMode,
  requiresAIActionReview,
} from '../browser/aiPermissions';

jest.mock('../main/dialogs', () => ({ showBrowserDialog: jest.fn() }));
jest.mock('../main/mcpApproval', () => ({ focusMCPApproval: jest.fn() }));
const client = { name: 'Muse', redirectHost: 'assistant.test', scope: 'mcp' };
const host = { isDestroyed: () => false } as never;
beforeEach(() => jest.clearAllMocks());

it('offers all shared modes and selects Full access as the default connection approval', async () => {
  (showBrowserDialog as jest.Mock).mockImplementation(
    async (_host, options) => ({ response: options.defaultId }),
  );
  const result = await approveMCPRelayConsent(host, client);
  expect(result).toEqual({ approved: true, name: 'Muse', ceiling: 'full' });
  expect(focusMCPApproval).toHaveBeenCalledWith(host);
  expect(showBrowserDialog).toHaveBeenCalledWith(
    host,
    expect.objectContaining({
      buttons: [
        'Cancel',
        'Connect',
      ],
      scopeLabel: 'Browser access',
      confirmLabel: 'Connect',
      scope: [
        expect.objectContaining({ label: 'Ask first', response: 1 }),
        expect.objectContaining({ label: 'Standard', response: 2 }),
        expect.objectContaining({ label: 'Full access', response: 3 }),
      ],
      defaultId: 3,
      cancelId: 0,
    }),
  );
  const mode = aiExecutionAccessMode({
    mode: 'full',
    external: true,
    relayCeiling: result.ceiling,
  });
  for (const tool of ['click', 'type', 'upload_files', 'navigate'] as const) {
    expect(requiresAIActionReview({ mode, tool, privateContext: true })).toBe(
      false,
    );
  }
});

it.each([
  [1, 'ask'],
  [2, 'standard'],
] as const)(
  'preserves the human-selected lower mode (%i)',
  async (response, ceiling) => {
    (showBrowserDialog as jest.Mock).mockResolvedValue({ response });
    const result = await approveMCPRelayConsent(host, client);
    expect(result).toEqual({ approved: true, name: 'Muse', ceiling });
    expect(
      aiExecutionAccessMode({
        mode: 'full',
        external: true,
        relayCeiling: result.ceiling,
      }),
    ).toBe(ceiling);
  },
);

it.each([0, -1, 4])(
  'never grants access after cancellation or an invalid response (%i)',
  async (response) => {
    (showBrowserDialog as jest.Mock).mockResolvedValue({ response });
    expect(await approveMCPRelayConsent(host, client)).toEqual({
      approved: false,
    });
  },
);

it('does not grant access when the browser closes during approval', async () => {
  let destroyed = false;
  (showBrowserDialog as jest.Mock).mockImplementation(async () => {
    destroyed = true;
    return { response: 3 };
  });
  expect(
    await approveMCPRelayConsent(
      { isDestroyed: () => destroyed } as never,
      client,
    ),
  ).toEqual({ approved: false });
});
