export type BrowserLockState = BrowserLockTiming & {
  enabled: boolean;
  locked: boolean;
  touchID: boolean;
  touchAvailable: boolean;
  allowAI: boolean;
  error?: string;
};

export type BrowserLockRequest =
  | { action: 'status' | 'lock' | 'touch' }
  | { action: 'unlock' | 'disable'; passcode: string }
  | (Partial<BrowserLockTiming> & {
      action: 'save';
      passcode: string;
      next?: string;
      touchID: boolean;
      allowAI: boolean;
    });

export type BrowserLockTiming = {
  // Zero disables idle locking. A null delay ignores computer lock and sleep.
  idleMinutes: number;
  screenDelayMinutes: number | null;
};
export const maxLockMinutes = 1440;

export function lockTiming(
  value: Partial<BrowserLockTiming>,
): BrowserLockTiming {
  const { idleMinutes = 0, screenDelayMinutes = 0 } = value;
  const valid = (minutes: number) =>
    Number.isInteger(minutes) && minutes >= 0 && minutes <= maxLockMinutes;
  if (
    !valid(idleMinutes) ||
    (screenDelayMinutes !== null && !valid(screenDelayMinutes))
  )
    throw new Error('Choose a whole number of minutes from 1 to 1,440.');
  return { idleMinutes, screenDelayMinutes };
}
