import { browser } from '../browser/client';

it('shows feedback only after the clipboard write succeeds', async () => {
  let finish!: () => void;
  const writeText = jest.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  const feedback = jest.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  window.electron = { browser: { copyForAIFeedback: feedback } } as any;
  const copy = browser.copyForAI('kudium://collection/studio?space=default');
  expect(feedback).not.toHaveBeenCalled();
  finish();
  await copy;
  expect(feedback).toHaveBeenCalledTimes(1);
});

it('does not report success after a rejected clipboard write', async () => {
  const feedback = jest.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: jest.fn().mockRejectedValue(new Error('Copy denied')) } });
  window.electron = { browser: { copyForAIFeedback: feedback } } as any;
  await expect(browser.copyForAI('kudium://group/work')).rejects.toThrow('Copy denied');
  expect(feedback).not.toHaveBeenCalled();
});

it('preserves a successful copy if feedback is unavailable', async () => {
  const writeText = jest.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  window.electron = { browser: { copyForAIFeedback: jest.fn().mockRejectedValue(new Error('Window closed')) } } as any;
  await expect(browser.copyForAI('kudium://group/work')).resolves.toBeUndefined();
  window.electron = { browser: {} } as any;
  await expect(browser.copyForAI('kudium://group/work')).resolves.toBeUndefined();
  expect(writeText).toHaveBeenCalledTimes(2);
});
