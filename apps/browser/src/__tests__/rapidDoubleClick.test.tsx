import { renderHook } from '@testing-library/react';
import { useRapidDoubleClick } from '../utils/hooks/useRapidDoubleClick';

const click = (timeStamp: number, detail: number, button = 0) => ({
  timeStamp,
  detail,
  button,
});
test('accepts a rapid same-target double click once, without waiting on single clicks', () => {
  const { result } = renderHook(useRapidDoubleClick);
  result.current.record('group:one', click(100, 1));
  result.current.record('group:one', click(290, 2));
  expect(result.current.consume('group:one', click(291, 2))).toBe(true);
  expect(result.current.consume('group:one', click(291, 2))).toBe(false);
});
test('rejects slower OS double-click pairs, different targets, keyboard clicks and other buttons', () => {
  const { result } = renderHook(useRapidDoubleClick);
  result.current.record('group:one', click(100, 1));
  result.current.record('group:one', click(451, 2));
  expect(result.current.consume('group:one', click(452, 2))).toBe(false);
  result.current.record('group:one', click(500, 1));
  result.current.record('group:two', click(550, 2));
  expect(result.current.consume('group:two', click(551, 2))).toBe(false);
  for (const event of [click(600, 0), click(600, 1, 2)]) {
    result.current.record('group:one', event);
    result.current.record('group:one', click(610, 2));
    expect(result.current.consume('group:one', click(611, 2))).toBe(false);
  }
});
