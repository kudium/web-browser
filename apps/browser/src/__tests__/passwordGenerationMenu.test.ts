/** @jest-environment node */
import { EventEmitter } from 'node:events';
import { clipboard, dialog } from 'electron';
import { passwordGenerationMenu } from '../main/passwordGenerationMenu';
import {
  captureActionField,
  readActionFieldContext,
  fillActionField,
} from '../main/hookActionField';
jest.mock('electron', () => ({
  clipboard: { writeText: jest.fn() },
  dialog: { showMessageBox: jest.fn().mockResolvedValue({}) },
}));
jest.mock('../main/hookActionField', () => ({
  captureActionField: jest.fn(),
  readActionFieldContext: jest.fn(),
  fillActionField: jest.fn(),
}));
const params: any = {
  isEditable: true,
  formControlType: 'input-password',
  x: 12,
  y: 34,
};
function fixture(patch: any = {}) {
  let allowed = true;
  const contents: any = Object.assign(new EventEmitter(), {
    getURL: () => 'https://example.com/register',
    isDestroyed: () => false,
  });
  const owner: any = { isDestroyed: () => false };
  const item = passwordGenerationMenu(
    owner,
    contents,
    { ...params, ...patch },
    () => allowed,
  );
  return {
    contents,
    item,
    run: () => (item.click as any)(),
    revoke: () => {
      allowed = false;
    },
  };
}
beforeEach(() => {
  jest.clearAllMocks();
  (captureActionField as jest.Mock).mockResolvedValue(true);
  (readActionFieldContext as jest.Mock).mockResolvedValue({
    field: { type: 'password', minLength: 12, maxLength: 20 },
  });
  (fillActionField as jest.Mock).mockResolvedValue(undefined);
});
test('fills the bound password field, respects length, and never copies or reads saved data', async () => {
  const f = fixture();
  expect(fillActionField).not.toHaveBeenCalled();
  expect(clipboard.writeText).not.toHaveBeenCalled();
  await f.run();
  expect(captureActionField).toHaveBeenCalledWith(
    f.contents,
    expect.anything(),
    expect.any(String),
    { clickedOnly: true, world: 1114 },
  );
  const value = (fillActionField as jest.Mock).mock.calls[0][2];
  expect(value).toHaveLength(20);
  expect(value).toMatch(/[A-Z]/);
  expect(value).toMatch(/[a-z]/);
  expect(value).toMatch(/[2-9]/);
  expect(value).toMatch(/[!@#$%&*]/);
  expect(clipboard.writeText).not.toHaveBeenCalled();
});
test.each([
  { isEditable: false },
  { formControlType: 'input-text' },
  { frameURL: 'https://foreign.example/frame' },
])('copies when no eligible password field is available: %j', async (patch) => {
  const f = fixture(patch);
  await f.run();
  expect(captureActionField).not.toHaveBeenCalled();
  expect(fillActionField).not.toHaveBeenCalled();
  expect((clipboard.writeText as jest.Mock).mock.calls[0][0]).toHaveLength(24);
});
test.each(['navigation', 'revoked'])(
  'stale %s cancels without clipboard or field mutation',
  async (kind) => {
    const f = fixture();
    if (kind === 'navigation') f.contents.emit('did-start-navigation');
    else f.revoke();
    await f.run();
    expect(fillActionField).not.toHaveBeenCalled();
    expect(clipboard.writeText).not.toHaveBeenCalled();
  },
);
test('rejects incompatible limits without shortening into a weak password', async () => {
  (readActionFieldContext as jest.Mock).mockResolvedValue({
    field: { type: 'password', maxLength: 8 },
  });
  await fixture().run();
  expect(fillActionField).not.toHaveBeenCalled();
  expect(clipboard.writeText).not.toHaveBeenCalled();
  expect(dialog.showMessageBox).toHaveBeenCalled();
});
test('a field changed after capture does not redirect to clipboard', async () => {
  (readActionFieldContext as jest.Mock).mockRejectedValue(Error('changed'));
  await fixture().run();
  expect(fillActionField).not.toHaveBeenCalled();
  expect(clipboard.writeText).not.toHaveBeenCalled();
  expect(dialog.showMessageBox).toHaveBeenCalled();
});
test('renderer capture deadline cannot hang the action or fill a late target', async () => {
  jest.useFakeTimers();
  try {
    (captureActionField as jest.Mock).mockReturnValue(new Promise(() => {}));
    const f = fixture(),
      pending = f.run();
    await jest.advanceTimersByTimeAsync(61);
    await pending;
    expect(fillActionField).not.toHaveBeenCalled();
    expect(clipboard.writeText).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});
