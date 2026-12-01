import { app, type BrowserWindow } from 'electron';
import { randomUUID } from 'crypto';

export const MCP_APPROVAL_LINK = 'kudium://mcp-approval';
/** A deep link is attention only. It never grants access or carries credentials. */
export function focusMCPApproval(owner: BrowserWindow) {
  if (owner.isDestroyed()) return;
  if (owner.isMinimized()) owner.restore();
  owner.show();
  app.focus({ steal: true });
  const children = owner
    .getChildWindows()
    .filter((child) => !child.isDestroyed());
  const modal = children.find((child) => child.isModal()) || children.at(-1);
  if (!owner.isFocused() && !modal?.isFocused()) {
    owner.flashFrame(true);
    owner.once('focus', () => {
      if (!owner.isDestroyed()) owner.flashFrame(false);
    });
  }
  owner.focus();
  modal?.show();
  modal?.focus();
  if (owner.isFocused() || modal?.isFocused()) owner.flashFrame(false);
}

/** One pending review per controller, bounded and revocable independently of a tool call. */
export class MCPAccessReview {
  private pending?: {
    id: string;
    controller: AbortController;
    result: 'pending' | 'approved' | 'declined' | 'cancelled';
    timer: ReturnType<typeof setTimeout>;
  };
  status() {
    if (!this.pending) return undefined;
    return {
      requestId: this.pending.id,
      status: this.pending.result,
      humanRequired: this.pending.result === 'pending',
      approvalAction: {
        label: 'Review access in Kudium Browser',
        url: MCP_APPROVAL_LINK,
      },
      deepLink: MCP_APPROVAL_LINK,
      next:
        this.pending.result === 'pending'
          ? 'Show approvalAction as a Markdown link. Wait for the user, then call get_access. Do not assume access is granted or retry the request.'
          : 'Check effectiveMode in get_access before continuing.',
    };
  }
  start(review: (signal: AbortSignal) => Promise<boolean>) {
    if (this.pending?.result === 'pending') return this.status()!;
    this.cancel();
    const pending = {
      id: randomUUID(),
      controller: new AbortController(),
      result: 'pending' as 'pending' | 'approved' | 'declined' | 'cancelled',
      timer: setTimeout(() => this.cancel(), 120000),
    };
    pending.timer.unref?.();
    this.pending = pending;
    void Promise.resolve()
      .then(() => review(pending.controller.signal))
      .then((approved) => {
        if (!pending.controller.signal.aborted)
          pending.result = approved ? 'approved' : 'declined';
        clearTimeout(pending.timer);
        return null;
      })
      .catch(() => {
        pending.result = 'cancelled';
        clearTimeout(pending.timer);
      });
    return this.status()!;
  }
  approved(signal: AbortSignal) {
    if (this.pending?.controller.signal === signal && !signal.aborted) {
      this.pending.result = 'approved';
      clearTimeout(this.pending.timer);
    }
  }
  cancel() {
    if (!this.pending) return;
    clearTimeout(this.pending.timer);
    if (this.pending.result === 'pending') this.pending.result = 'cancelled';
    this.pending.controller.abort();
  }
}
