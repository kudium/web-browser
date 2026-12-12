import { randomUUID } from 'crypto';
import type { WebContents } from 'electron';
import { withFrames } from './aiFrames';

export const AI_EVALUATE_MAX_BYTES = 100 * 1024;
export interface AIEvaluateRequest {
  tabId: string;
  frameId?: string;
  source: string;
  args?: unknown;
  intent: string;
  timeoutMs: number;
}
export interface AIEvaluateResult {
  ok: boolean;
  value?: unknown;
  truncated?: boolean;
  valueBytes?: number;
  logs: string[];
  error?: string;
  url: string;
  durationMs: number;
}
export function aiEvaluateRequest(
  input: Record<string, unknown>,
): AIEvaluateRequest {
  if (typeof input.tabId !== 'string' || !input.tabId.trim())
    throw new Error('evaluate requires tabId.');
  if (
    typeof input.source !== 'string' ||
    !input.source.trim() ||
    input.source.length > 65536
  )
    throw new Error(
      'source must be a nonempty async function body of at most 65536 characters.',
    );
  if (
    typeof input.intent !== 'string' ||
    !input.intent.trim() ||
    input.intent.length > 200 ||
    /[\r\n]/.test(input.intent)
  )
    throw new Error(
      'intent must be a nonempty line of at most 200 characters.',
    );
  if (
    input.frameId !== undefined &&
    (typeof input.frameId !== 'string' || !input.frameId.trim())
  )
    throw new Error('frameId must be a nonempty string from list_frames.');
  const timeoutMs = input.timeoutMs ?? 10000;
  if (
    !Number.isInteger(timeoutMs) ||
    Number(timeoutMs) < 100 ||
    Number(timeoutMs) > 30000
  )
    throw new Error('timeoutMs must be between 100 and 30000.');
  if (input.args !== undefined) {
    const json = JSON.stringify(input.args);
    if (json === undefined || Buffer.byteLength(json) > AI_EVALUATE_MAX_BYTES)
      throw new Error('args must be JSON of at most 100 KB.');
  }
  return {
    tabId: input.tabId,
    source: input.source,
    intent: input.intent.trim(),
    args: input.args,
    frameId: input.frameId as string | undefined,
    timeoutMs: Number(timeoutMs),
  };
}

export interface AIEvaluateFrame {
  id: string;
  url: string;
  loaderId?: string;
}
export async function evaluationFrame(
  contents: WebContents,
  frameId: string | undefined,
  signal: AbortSignal,
): Promise<AIEvaluateFrame> {
  return withFrames(contents, signal, async (_send, frames) => {
    const frame = frameId
      ? frames.find((item) => item.id === frameId)
      : frames.find((item) => !item.parentId);
    if (!frame)
      throw new Error('Frame does not belong to this tab. List frames again.');
    if (!/^(https?:|about:blank$|about:srcdoc$)/.test(frame.url))
      throw new Error('Only webpage frames can be evaluated.');
    return { id: frame.id, url: frame.url, loaderId: frame.loaderId };
  });
}

/** Serialize inside the page, so large values never cross the protocol boundary. */
export function evaluateExpression(source: string, args: unknown): string {
  return `(async () => {
    try {
      const value = await (async (args) => {\n${source}\n})(${args === undefined ? 'undefined' : JSON.stringify(args)});
      const json = JSON.stringify(value, (_key, item) => {
        if (typeof item === 'function' || typeof item === 'symbol' || typeof item === 'undefined' || typeof item === 'bigint' ||
            (typeof item === 'number' && !Number.isFinite(item)) || item instanceof Node || item === window)
          throw new Error('Return value is not JSON-serializable. Return plain JSON data.');
        return item;
      });
      if (json === undefined) throw new Error('Return value is not JSON-serializable. Return plain JSON data.');
      const bytes = new TextEncoder().encode(json).length;
      if (bytes > ${AI_EVALUATE_MAX_BYTES}) {
        let low=0, high=Math.min(json.length, ${AI_EVALUATE_MAX_BYTES});
        const encoder=new TextEncoder();
        while(low<high) {
          const middle=Math.ceil((low+high)/2);
          if(encoder.encode(JSON.stringify(json.slice(0,middle))).length<=${AI_EVALUATE_MAX_BYTES}) low=middle;
          else high=middle-1;
        }
        const prefix=json.slice(0,low);
        return {ok:true,value:prefix,truncated:true,valueBytes:bytes};
      }
      return {ok:true,value:JSON.parse(json)};
    } catch (error) {
      return {ok:false,error:String(error && error.stack || error).split('\\n').slice(0,6).join('\\n').slice(0,4000)};
    }
  })()`;
}

/** Main-world execution, including cross-process and srcdoc frames. Never retries. */
export async function evaluateAIPage(
  contents: WebContents,
  request: AIEvaluateRequest,
  expected: AIEvaluateFrame,
  signal: AbortSignal,
): Promise<AIEvaluateResult> {
  const started = Date.now();
  const logs: string[] = [];
  const fail = (error: unknown): AIEvaluateResult => {
    const message = String((error as Error)?.message || error);
    return {
      ok: false,
      logs,
      error: /navigated|execution context.*destroyed|Cannot find context/i.test(
        message,
      )
        ? 'frame navigated'
        : message.split('\n').slice(0, 6).join('\n').slice(0, 4000),
      url: expected.url,
      durationMs: Date.now() - started,
    };
  };
  let executing = false;
  let activeSession: string | undefined;
  const terminate = () => {
    if (!executing) return;
    try {
      contents.debugger
        .sendCommand('Runtime.terminateExecution', undefined, activeSession)
        .catch(() => {});
    } catch {
      /* tab closed */
    }
  };
  // Register before the protocol lease, so Stop terminates execution before detach.
  signal.addEventListener('abort', terminate, { once: true });
  try {
    return await withFrames(
      contents,
      signal,
      async (send, frames) => {
        const frame = frames.find((item) => item.id === expected.id);
        if (
          !frame ||
          frame.url !== expected.url ||
          frame.loaderId !== expected.loaderId
        )
          throw new Error('frame navigated');
        activeSession = frame.sessionId;
        let contextId: number | undefined;
        let running = false;
        let navigated = false;
        let commandSettled = false;
        const binding = `__kudiumEvaluate_${randomUUID().replace(/-/g, '')}`;
        let resolveResult: (value: Record<string, unknown>) => void = () => {};
        const completed = new Promise<Record<string, unknown>>((resolve) => {
          resolveResult = resolve;
        });
        let rejectRun: (error: Error) => void = () => {};
        const cancelled = new Promise<never>((_resolve, reject) => {
          rejectRun = reject;
        });
        // A failure during setup must not leave an unhandled rejection.
        cancelled.catch(() => {});
        const message = (
          _event: unknown,
          method: string,
          params: any,
          sessionId?: string,
        ) => {
          if ((sessionId || undefined) !== frame.sessionId) return;
          if (
            method === 'Runtime.executionContextCreated' &&
            params.context?.auxData?.frameId === frame.id &&
            params.context.auxData.isDefault
          )
            contextId = params.context.id;
          if (
            (method === 'Page.frameNavigated' &&
              params.frame?.id === frame.id) ||
            (method === 'Page.frameDetached' && params.frameId === frame.id) ||
            (method === 'Runtime.executionContextDestroyed' &&
              params.executionContextId === contextId)
          ) {
            navigated = true;
            if (commandSettled) rejectRun(new Error('frame navigated'));
          }
          if (
            running &&
            method === 'Runtime.bindingCalled' &&
            params.name === binding &&
            params.executionContextId === contextId
          ) {
            try {
              const value = JSON.parse(params.payload);
              if (!value || typeof value.ok !== 'boolean')
                throw new Error('Invalid evaluation result.');
              resolveResult(value);
            } catch {
              rejectRun(new Error('Invalid evaluation result.'));
            }
          }
          if (
            running &&
            method === 'Runtime.consoleAPICalled' &&
            params.executionContextId === contextId &&
            ['log', 'warning', 'error'].includes(params.type) &&
            logs.length < 50
          ) {
            const text = (params.args || [])
              .map((arg: any) =>
                arg.value !== undefined
                  ? String(arg.value)
                  : arg.description || arg.type,
              )
              .join(' ');
            logs.push(`${params.type}: ${text}`.slice(0, 2000));
          }
        };
        const abort = () => {
          rejectRun(new Error('Stopped.'));
        };
        let timer: ReturnType<typeof setTimeout> | undefined;
        contents.debugger.on('message', message);
        signal.addEventListener('abort', abort, { once: true });
        try {
          await send('Page.enable', undefined, frame.sessionId);
          await send('Runtime.enable', undefined, frame.sessionId);
          if (contextId === undefined)
            throw new Error(
              'Frame main-world context is unavailable. List frames again.',
            );
          signal.throwIfAborted();
          if (navigated) throw new Error('frame navigated');
          await send(
            'Runtime.addBinding',
            { name: binding, executionContextId: contextId },
            frame.sessionId,
          );
          signal.throwIfAborted();
          if (navigated) throw new Error('frame navigated');
          running = true;
          executing = true;
          timer = setTimeout(() => {
            terminate();
            rejectRun(
              new Error(`Evaluation timed out after ${request.timeoutMs} ms.`),
            );
          }, request.timeoutMs);
          // Do not retain a CDP awaitPromise callback across frame destruction.
          // The temporary binding delivers completion without a pending V8 promise handle.
          const dispatched = await Promise.race([
            send(
              'Runtime.evaluate',
              {
                expression: `(() => { const deliver = globalThis[${JSON.stringify(binding)}]; ${evaluateExpression(request.source, request.args)}.then(value => deliver(JSON.stringify(value))); return true; })()`,
                contextId,
                awaitPromise: false,
                returnByValue: true,
                timeout: request.timeoutMs,
                userGesture: true,
              },
              frame.sessionId,
            ),
            cancelled,
          ]);
          commandSettled = true;
          if (navigated) throw new Error('frame navigated');
          if (dispatched.exceptionDetails)
            throw new Error(
              dispatched.exceptionDetails.exception?.description ||
                dispatched.exceptionDetails.text ||
                'Evaluation failed.',
            );
          const result = await Promise.race([completed, cancelled]);
          running = false;
          if (navigated) throw new Error('frame navigated');
          return {
            ...result,
            logs,
            url: frame.url,
            durationMs: Date.now() - started,
          } as AIEvaluateResult;
        } catch (error) {
          if (navigated) throw new Error('frame navigated');
          throw error;
        } finally {
          running = false;
          executing = false;
          clearTimeout(timer);
          signal.removeEventListener('abort', abort);
          contents.debugger.removeListener('message', message);
          // A detach also drops protocol bindings. Delete its page property only
          // in the original live context; never touch a replacement document.
          if (!signal.aborted && !navigated) {
            await send(
              'Runtime.removeBinding',
              { name: binding },
              frame.sessionId,
            ).catch(() => {});
            await send(
              'Runtime.evaluate',
              {
                expression: `delete globalThis[${JSON.stringify(binding)}]`,
                contextId,
                timeout: 100,
              },
              frame.sessionId,
            ).catch(() => {});
          }
        }
      },
      { timeoutMs: request.timeoutMs + 2000 },
    );
  } catch (error) {
    return fail(error);
  } finally {
    signal.removeEventListener('abort', terminate);
  }
}
