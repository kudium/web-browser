/** @jest-environment node */
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import { spawn } from 'child_process';
import { gitOperation, runGitMutation, GitOperationStopped } from '../main/projectGitOperation';
jest.mock('child_process',()=>({spawn:jest.fn(),execFile:jest.fn()}));
afterEach(()=>{jest.useRealTimers();jest.restoreAllMocks();});
it('has no committing time limit, but responds to explicit cancellation', async () => {
  jest.useFakeTimers();
  const child = Object.assign(new EventEmitter(),{pid:456789,stdout:new PassThrough(),stderr:new PassThrough()});
  (spawn as jest.Mock).mockReturnValue(child);
  const kill = jest.spyOn(process,'kill').mockImplementation(()=>true);
  const controller = new AbortController();
  const phase = jest.fn();
  const command = gitOperation.run({signal:controller.signal,onPhase:phase},()=>runGitMutation('/fixture',['commit','-m','feat: test'],{},()=>{}));
  const outcome = expect(command).rejects.toBeInstanceOf(GitOperationStopped);
  jest.advanceTimersByTime(10*60*1000);
  expect(kill).not.toHaveBeenCalled();
  expect(phase).toHaveBeenCalledWith('commit');
  controller.abort();
  expect(kill).toHaveBeenCalledWith(-child.pid,'SIGTERM');
  child.emit('close',null);
  await outcome;
  expect(jest.getTimerCount()).toBe(0);
});
it('keeps an operation that already succeeded successful when Stop races with process exit', async () => {
  const child = Object.assign(new EventEmitter(),{pid:456789,stdout:new PassThrough(),stderr:new PassThrough()});
  (spawn as jest.Mock).mockReturnValue(child);
  jest.spyOn(process,'kill').mockImplementation(()=>true);
  const controller = new AbortController();
  const command = gitOperation.run({signal:controller.signal},()=>runGitMutation('/fixture',['push'],{},()=>{}));
  controller.abort();child.emit('close',0);
  await expect(command).resolves.toBe('');
});
