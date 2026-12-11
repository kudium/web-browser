import { AIGroupContextPermission } from '../main/aiGroupContextPermission';
import {
  aiGroupContextPolicy,
  validAIGroupContextPolicy,
} from '../browser/aiGroupContextPolicy';

const options = (patch = {}) => ({
  policy: 'ask-per-session' as const,
  current: 'work',
  next: 'home',
  signal: new AbortController().signal,
  check: jest.fn(),
  review: jest.fn().mockResolvedValue(true),
  ...patch,
});

it('defaults unset group context to Always allow while preserving explicit choices', () => {
  expect(aiGroupContextPolicy(undefined)).toBe('always-allow');
  expect(aiGroupContextPolicy('invalid')).toBe('always-allow');
  expect(validAIGroupContextPolicy('invalid')).toBe(false);
  expect(aiGroupContextPolicy('ask-per-session')).toBe('ask-per-session');
  expect(aiGroupContextPolicy('disallow')).toBe('disallow');
});
it('asks once for browser-wide group switching, then allows other groups and All groups', async () => {
  const permission = new AIGroupContextPermission();
  const request = options();
  await permission.authorize(request);
  await permission.authorize({ ...request, current: 'home', next: 'another' });
  await permission.authorize({ ...request, current: 'another', next: null });
  expect(request.review).toHaveBeenCalledTimes(1);
  expect(request.review).toHaveBeenCalledWith(true);
});
it('keeps approval isolated across sessions and resets it when the session ends', async () => {
  const first = new AIGroupContextPermission(),
    second = new AIGroupContextPermission();
  const request = options();
  await first.authorize(request);
  await second.authorize(request);
  first.reset();
  await first.authorize(request);
  expect(request.review).toHaveBeenCalledTimes(3);
});
it('always allows without prompting and disallows without native approval', async () => {
  const permission = new AIGroupContextPermission(),
    request = options();
  await permission.authorize({ ...request, policy: 'always-allow' });
  await expect(
    permission.authorize({ ...request, policy: 'disallow' }),
  ).rejects.toThrow('Ask the user in chat');
  expect(request.review).not.toHaveBeenCalled();
});
it('asks on every actual change, including after a session approval', async () => {
  const permission = new AIGroupContextPermission(),
    request = options();
  await permission.authorize(request);
  await permission.authorize({ ...request, policy: 'ask-every-time' });
  await permission.authorize({
    ...request,
    policy: 'ask-every-time',
    current: 'home',
    next: null,
  });
  expect(request.review).toHaveBeenCalledTimes(3);
  expect(request.review).toHaveBeenLastCalledWith(false);
  await permission.authorize({
    ...request,
    current: 'work',
    next: 'work',
    policy: 'disallow',
  });
  expect(request.review).toHaveBeenCalledTimes(3);
});
it('remembers a declined session request and never repeats the prompt for another group', async () => {
  const permission = new AIGroupContextPermission(),
    request = options({ review: jest.fn().mockResolvedValue(false) });
  await expect(permission.authorize(request)).rejects.toThrow('User declined');
  await expect(
    permission.authorize({ ...request, next: 'another' }),
  ).rejects.toThrow('Do not request approval again');
  expect(request.review).toHaveBeenCalledTimes(1);
});
it('coalesces simultaneous first-session approval requests', async () => {
  let finish!: (allowed: boolean) => void;
  const permission = new AIGroupContextPermission();
  const request = options({
    review: jest.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    ),
  });
  const first = permission.authorize(request),
    second = permission.authorize({ ...request, next: null });
  expect(request.review).toHaveBeenCalledTimes(1);
  finish(true);
  await Promise.all([first, second]);
});
it('does not retain approval after cancellation, authority changes or a reset during review', async () => {
  for (const kind of ['abort', 'authority', 'reset']) {
    const permission = new AIGroupContextPermission(),
      controller = new AbortController();
    let stale = false;
    const request = options({
      signal: controller.signal,
      check: () => {
        if (stale) throw new Error('Changed authority');
      },
      review: jest.fn(async () => {
        if (kind === 'abort') controller.abort(new Error('Stopped'));
        if (kind === 'authority') stale = true;
        if (kind === 'reset') permission.reset();
        return true;
      }),
    });
    await expect(permission.authorize(request)).rejects.toThrow();
    const retry = options();
    await permission.authorize(retry);
    expect(retry.review).toHaveBeenCalledTimes(1);
  }
});

it('preserves the approved session decision through context and website authority invalidations', async () => {
  const permission = new AIGroupContextPermission(),
    request = options();
  await permission.authorize(request);
  for (const next of ['home', 'another', null]) {
    permission.invalidate();
    await permission.authorize({ ...request, next });
  }
  expect(request.review).toHaveBeenCalledTimes(1);
});

it('preserves a declined session decision without repeatedly asking after authority changes', async () => {
  const permission = new AIGroupContextPermission(),
    request = options({ review: jest.fn().mockResolvedValue(false) });
  await expect(permission.authorize(request)).rejects.toThrow('User declined');
  permission.invalidate();
  await expect(
    permission.authorize({ ...request, next: null }),
  ).rejects.toThrow('Do not request approval again');
  expect(request.review).toHaveBeenCalledTimes(1);
});

it('invalidates an old pending review without sharing it with a request under new authority', async () => {
  const permission = new AIGroupContextPermission();
  let finishOld!: (allowed: boolean) => void,
    finishNew!: (allowed: boolean) => void;
  const old = options({
    review: jest.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finishOld = resolve;
        }),
    ),
  });
  const oldApproval = permission.authorize(old);
  const rejection = expect(oldApproval).rejects.toThrow('permission changed');
  permission.invalidate();
  const next = options({
    review: jest.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finishNew = resolve;
        }),
    ),
  });
  const newApproval = permission.authorize(next);
  expect(next.review).toHaveBeenCalledTimes(1);
  finishOld(true);
  await rejection;
  finishNew(true);
  await newApproval;
  await permission.authorize(
    options({
      review: jest.fn().mockRejectedValue(new Error('Unexpected repeat')),
    }),
  );
});
