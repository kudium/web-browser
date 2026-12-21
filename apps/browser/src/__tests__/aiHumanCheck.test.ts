/** @jest-environment node */
import type { WebContents } from 'electron';
import {
  createAIHumanChecks,
  AIHumanCheckDependencies,
} from '../main/aiHumanCheck';
import { executeAIPageProtocol } from '../main/aiFrames';

jest.mock('../main/aiFrames', () => ({ executeAIPageProtocol: jest.fn() }));
const read = jest.mocked(executeAIPageProtocol);

beforeEach(() => {
  jest.useFakeTimers();
  read.mockReset();
});
afterEach(() => jest.useRealTimers());

it.each(['error', 'timeout', 'typing', 'loading', 'cancelled', 'clear'])(
  'resumes only after two confirmed clear reads (%s)',
  async (scenario) => {
    let revision = 1;
    const resume = jest.fn();
    const checks = createAIHumanChecks({
      emit: jest.fn(),
      humanControl: () => true,
      controlRevision: () => revision,
      resumeFromBanner: resume,
    } as unknown as AIHumanCheckDependencies);
    const page = {
      getURL: () => 'https://site.test/',
      isDestroyed: () => false,
      isLoadingMainFrame: () => false,
    } as WebContents;
    read.mockResolvedValue({ ready: true, typing: false });
    checks.watchHumanCheck(page, 1);
    await jest.advanceTimersByTimeAsync(1000);
    expect(resume).not.toHaveBeenCalled();
    if (scenario === 'error')
      read.mockRejectedValueOnce(new Error('No observation'));
    if (scenario === 'timeout')
      read.mockImplementationOnce(
        (_, __, signal) =>
          new Promise((_, reject) =>
            signal.addEventListener('abort', () =>
              reject(new Error('Timeout')),
            ),
          ),
      );
    if (scenario === 'typing')
      read.mockResolvedValueOnce({ ready: true, typing: true });
    if (scenario === 'loading')
      read.mockResolvedValueOnce({ ready: false, typing: false });
    if (scenario === 'cancelled') revision++;
    await jest.advanceTimersByTimeAsync(5000);
    expect(resume).toHaveBeenCalledTimes(scenario === 'clear' ? 1 : 0);
  },
);
