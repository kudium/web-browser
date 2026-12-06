import { AsyncLocalStorage } from 'async_hooks';
import { spawn, execFile } from 'child_process';

export type GitOperationPhase = 'commit' | 'push';
export const gitOperation = new AsyncLocalStorage<{
  signal: AbortSignal;
  onPhase?: (phase: GitOperationPhase) => void;
}>();
export class GitOperationStopped extends Error {
  constructor() { super('Git operation stopped.'); }
}

/** Run Git with its hooks, without a wall timeout. Cancellation owns the process tree. */
export function runGitMutation(
  root: string, args: string[], env: NodeJS.ProcessEnv, check: () => void,
): Promise<string> {
  const operation = gitOperation.getStore();
  if (operation?.signal.aborted) return Promise.reject(new GitOperationStopped());
  check();
  operation?.onPhase?.(args[0] as GitOperationPhase);
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['-c', 'core.fsmonitor=false', '-c', 'color.ui=false', ...args], {
      cwd: root, env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let bytes = 0;
    let overflow = false;
    let stopped = false;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    const kill = (force = false) => {
      if (!child.pid) return;
      if (process.platform === 'win32') {
        execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {});
      } else {
        try { process.kill(-child.pid, force ? 'SIGKILL' : 'SIGTERM'); } catch { /* Already exited. */ }
      }
    };
    const terminate = () => {
      kill();
      if (!killTimer) killTimer = setTimeout(() => kill(true), 2000);
    };
    const stop = () => { stopped = true; terminate(); };
    const collect = (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 2 * 1024 * 1024) { overflow = true; terminate(); }
      else output += chunk.toString();
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    const cleanup = () => {
      operation?.signal.removeEventListener('abort', stop);
      if (killTimer) clearTimeout(killTimer);
    };
    child.on('error', error => { cleanup(); reject(error); });
    child.on('close', code => {
      cleanup();
      if (overflow) reject(new Error('Git output is too large. Review repository hook output in the terminal.'));
      else if (stopped && code !== 0) reject(new GitOperationStopped());
      else if (code !== 0) reject(new Error(output.trim() || `Git ${args[0]} failed (exit ${code}).`));
      else {
        try { check(); resolve(output); } catch (error) { reject(error); }
      }
    });
    operation?.signal.addEventListener('abort', stop, {once:true});
    if (operation?.signal.aborted) stop();
  });
}
