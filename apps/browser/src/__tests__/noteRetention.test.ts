import { clearUnusedNotes } from '../utils/noteRetention';
import { windowWorkspace } from '../utils/windowWorkspace';

jest.mock('../utils/windowWorkspace', () => ({ windowWorkspace: { state: jest.fn() } }));
const key = 'kudiumbrowser-ai-page-notePins';
const request = jest.fn(async () => 2);
beforeEach(() => {
  localStorage.clear();
  request.mockClear();
  (windowWorkspace.state as jest.Mock).mockReturnValue(undefined);
  Object.defineProperty(window, 'electron', { configurable: true, value: { passwordManager: request } });
});
it('sends pinned notes to keep, and passes a preview through', async () => {
  localStorage.setItem(key, '["a"]');
  expect(await clearUnusedNotes(90)).toBe(2);
  expect(request).toHaveBeenCalledWith({ action: 'notePrune', keep: ['a'], previewDays: 90 });
});
it.each(['{broken', '{}', '[1]'])('deletes nothing when pins cannot be read: %s', async (saved) => {
  localStorage.setItem(key, saved);
  expect(await clearUnusedNotes()).toBe(0);
  expect(request).not.toHaveBeenCalled();
});
it.each([{ private: true }, { kind: 'temporary' }])('never runs in a private or temporary window', async (state) => {
  (windowWorkspace.state as jest.Mock).mockReturnValue(state);
  expect(await clearUnusedNotes()).toBe(0);
  expect(request).not.toHaveBeenCalled();
});
