import { isDeviceTool } from '../browser/devices';
import { randomUUID } from 'crypto';

interface Operation {
  id: string;
  tool: string;
  controller: AbortController;
  status: 'running' | 'consent_pending' | 'completed' | 'failed' | 'cancelled';
  message?: string;
  result?: unknown;
  error?: string;
  pending: () => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Keep a reviewed operation alive when its caller receives a pending receipt. */
export class AIExternalOperations {
  private operations = new Map<string, Operation>();
  async run<T>(
    owner: string,
    tool: string,
    signal: AbortSignal,
    work: (signal: AbortSignal) => Promise<T>,
  ): Promise<T | Record<string, unknown>> {
    // Devices owns its own approval lifecycle. Its requests never produce
    // browser consent receipts or replace one awaiting get_operation.
    if (isDeviceTool(tool)) return work(signal);
    const previous = this.operations.get(owner);
    if (previous && ['running', 'consent_pending'].includes(previous.status))
      throw new Error(
        'This AI has an operation in progress. Poll get_operation; do not repeat its actions.',
      );
    if (previous) clearTimeout(previous.timer);
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    let notify!: () => void;
    const pending = new Promise<{ pending: true }>((resolve) => {
      notify = () => resolve({ pending: true });
    });
    const operation: Operation = {
      id: randomUUID(),
      tool,
      controller,
      status: 'running',
      pending: notify,
      timer: setTimeout(
        () => {
          controller.abort(new Error('Operation expired.'));
          this.operations.delete(owner);
        },
        15 * 60 * 1000,
      ),
    };
    operation.timer.unref?.();
    this.operations.set(owner, operation);
    const completed = Promise.resolve()
      .then(() => work(controller.signal))
      .then(
        (result) => {
          operation.result = result;
          operation.status = 'completed';
          return { result };
        },
        (reason) => {
          operation.error = (reason as Error).message || 'Operation failed.';
          operation.status = controller.signal.aborted ? 'cancelled' : 'failed';
          return { error: reason };
        },
      );
    const first = await Promise.race([completed, pending]);
    // Once a pending receipt is delivered, subsequent polling owns the request.
    // HTTP completion/disconnection cannot abandon a native review halfway through.
    signal.removeEventListener('abort', abort);
    if ('pending' in first) return this.read(owner, operation.id);
    if ('error' in first) throw first.error;
    return first.result;
  }
  pending(owner: string | undefined, message: string) {
    const operation = owner ? this.operations.get(owner) : undefined;
    if (
      !operation ||
      !['running', 'consent_pending'].includes(operation.status)
    )
      return;
    operation.status = 'consent_pending';
    operation.message = message.slice(0, 180);
    operation.pending();
  }
  resume(owner: string | undefined) {
    const operation = owner ? this.operations.get(owner) : undefined;
    if (operation?.status === 'consent_pending') operation.status = 'running';
  }
  read(owner: string, id: unknown, cancel = false) {
    const operation = this.operations.get(owner);
    if (!operation || operation.id !== id)
      throw new Error('Operation is unavailable in this AI session.');
    if (cancel && ['running', 'consent_pending'].includes(operation.status))
      operation.controller.abort(new Error('Operation cancelled.'));
    return {
      operationId: operation.id,
      tool: operation.tool,
      status: operation.status,
      pending: ['running', 'consent_pending'].includes(operation.status),
      ...(operation.message ? { message: operation.message } : {}),
      ...(operation.status === 'completed' ? { result: operation.result } : {}),
      ...(operation.error ? { error: operation.error } : {}),
      ...(['running', 'consent_pending'].includes(operation.status)
        ? {
            next: 'Poll get_operation with operationId. Do not repeat the triggering action.',
          }
        : {}),
    };
  }
  remove(owner: string) {
    const operation = this.operations.get(owner);
    if (!operation) return;
    clearTimeout(operation.timer);
    operation.controller.abort();
    this.operations.delete(owner);
  }
  dispose() {
    for (const owner of this.operations.keys()) this.remove(owner);
  }
}
