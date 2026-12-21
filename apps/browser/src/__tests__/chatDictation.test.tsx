import { act, fireEvent, render } from '@testing-library/react';
import { ChatDictation } from '../components/UI/ChatDictation';

function setup(dictate: jest.Mock) {
  Object.assign(window, { electron: { ai: { dictate } } });
  const fail = jest.fn();
  const append = jest.fn();
  const view = render(<ChatDictation append={append} fail={fail} />);
  fireEvent.click(view.getByLabelText('Dictate on this Mac'));
  return { ...view, fail, append };
}

it('waits for explicit model installation and surfaces permission errors', async () => {
  const dictate = jest.fn().mockResolvedValueOnce({ install: true })
    .mockResolvedValueOnce({ error: 'Microphone denied' });
  const view = setup(dictate);
  const download = await view.findByText('Download speech model');
  expect(dictate.mock.calls).toEqual([['check']]);
  fireEvent.click(download);
  await view.findByLabelText('Dictate on this Mac');
  expect(dictate.mock.calls[1]).toEqual(['install']);
  expect(view.fail).toHaveBeenCalledWith('Microphone denied');
  expect(view.append).not.toHaveBeenCalled();
});

it('releases late microphone access when the user changes chat', async () => {
  const stop = jest.fn();
  let grant!: (stream: unknown) => void;
  const pending = new Promise(resolve => { grant = resolve; });
  const getUserMedia = jest.fn(() => pending);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  const view = setup(jest.fn().mockResolvedValue({ ready: true }));
  await act(async () => { await Promise.resolve(); });
  expect(getUserMedia).toHaveBeenCalled();
  view.unmount();
  await act(async () => { grant({ getTracks: () => [{ stop }] }); });
  expect(stop).toHaveBeenCalled();
  expect(view.append).not.toHaveBeenCalled();
});
