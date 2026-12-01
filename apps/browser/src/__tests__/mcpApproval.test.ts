/** @jest-environment node */
import {
  MCPAccessReview,
  focusMCPApproval,
  MCP_APPROVAL_LINK,
} from '../main/mcpApproval';
import { app } from 'electron';
jest.mock('electron', () => ({ app: { focus: jest.fn() } }));
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};
it('returns an immediate action link while requiring actual human approval', async () => {
  let accept!: (value: boolean) => void;
  const gate = new MCPAccessReview();
  const review = jest.fn(
    () =>
      new Promise<boolean>((resolve) => {
        accept = resolve;
      }),
  );
  const result = gate.start(review);
  expect(result).toMatchObject({
    status: 'pending',
    humanRequired: true,
    approvalAction: { url: MCP_APPROVAL_LINK },
  });
  expect(result.deepLink).not.toContain('token');
  expect(gate.start(review).requestId).toBe(result.requestId);
  await flush();
  expect(review).toHaveBeenCalledTimes(1);
  accept(true);
  await flush();
  expect(gate.status()?.status).toBe('approved');
  gate.cancel();
});
it('preserves denials and ignores a late acceptance after cancellation', async () => {
  const gate = new MCPAccessReview();
  gate.start(async () => false);
  await flush();
  expect(gate.status()?.status).toBe('declined');
  let accept!: (value: boolean) => void;
  gate.start(
    () =>
      new Promise<boolean>((resolve) => {
        accept = resolve;
      }),
  );
  await flush();
  gate.cancel();
  accept(true);
  await flush();
  expect(gate.status()?.status).toBe('cancelled');
});
it('expires requests and aborts the dialog after two minutes', async () => {
  jest.useFakeTimers();
  const gate = new MCPAccessReview();
  let signal!: AbortSignal;
  gate.start(async (value) => {
    signal = value;
    return new Promise(() => {});
  });
  await flush();
  jest.advanceTimersByTime(120000);
  expect(signal.aborted).toBe(true);
  expect(gate.status()?.status).toBe('cancelled');
  jest.useRealTimers();
});
it('records approval before a permission-change invalidation cancels old work', async () => {
  const gate = new MCPAccessReview();
  gate.start(async (signal) => {
    gate.approved(signal);
    gate.cancel();
    return true;
  });
  await flush();
  expect(gate.status()?.status).toBe('approved');
});
it('restores and activates the browser and focuses its existing modal, without approving it', () => {
  const modal = {
    isDestroyed: () => false,
    isModal: () => true,
    isFocused: () => false,
    show: jest.fn(),
    focus: jest.fn(),
  };
  const owner = {
    isDestroyed: () => false,
    isMinimized: () => true,
    isFocused: () => false,
    restore: jest.fn(),
    show: jest.fn(),
    focus: jest.fn(),
    flashFrame: jest.fn(),
    once: jest.fn(),
    getChildWindows: () => [modal],
  };
  focusMCPApproval(owner as never);
  expect(owner.restore).toHaveBeenCalled();
  expect(app.focus).toHaveBeenCalledWith({ steal: true });
  expect(owner.show).toHaveBeenCalled();
  expect(modal.focus).toHaveBeenCalled();
  const clear = owner.once.mock.calls[0][1];
  clear();
  expect(owner.flashFrame).toHaveBeenLastCalledWith(false);
  expect(() =>
    focusMCPApproval({ isDestroyed: () => true } as never),
  ).not.toThrow();
});
