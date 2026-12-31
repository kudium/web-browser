import { browser } from '../browser/client';

it('uses the native clipboard bridge even when the page has focus', async () => {
  const writeText = jest.fn().mockRejectedValue(new DOMException('Document is not focused.', 'NotAllowedError'));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const copyForAI = jest.fn(async (_reference: string) => {});
  window.electron = { browser: { copyForAI } } as any;
  const reference = 'kudium://tab/one?group=work&space=default&fallback=https%3A%2F%2Fexample.test';
  await browser.copyForAI(reference);
  expect(copyForAI).toHaveBeenCalledWith(reference);
  expect(writeText).not.toHaveBeenCalled();
});

it('propagates native clipboard failures to the caller', async () => {
  const copyForAI = jest.fn().mockRejectedValue(new Error('Copy denied'));
  window.electron = { browser: { copyForAI } } as any;
  await expect(browser.copyForAI('kudium://group/work')).rejects.toThrow('Copy denied');
});
