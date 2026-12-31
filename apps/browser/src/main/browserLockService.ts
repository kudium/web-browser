import { randomBytes, scrypt, timingSafeEqual } from 'crypto';
import fs from 'fs';
import {
  lockTiming,
  type BrowserLockTiming,
  type BrowserLockRequest,
  type BrowserLockState,
} from '../browser/browserLock';
import { writePrivateFile } from './privateFile';

type Protection = BrowserLockTiming & {
  version: 1;
  salt: string;
  verifier: string;
  touchID: boolean;
  allowAI: boolean;
  failures: number;
  retryAt: number;
};

function derive(passcode: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      passcode,
      Buffer.from(salt, 'hex'),
      32,
      {
        N: 65536,
        r: 8,
        p: 2,
        maxmem: 96 * 1024 * 1024,
      },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

function validPasscode(value: unknown): value is string {
  return (
    typeof value === 'string' && value.length <= 128 && value.trim().length >= 6
  );
}

export class BrowserLockService {
  private saved?: Protection;
  private locked = false;
  private damaged = false;
  private busy = false;
  private revision = 0;

  constructor(
    private file: string,
    private biometric: { available(): boolean; prompt(): Promise<void> },
    private changed: (state: BrowserLockState) => void,
  ) {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (
        data.version !== 1 ||
        typeof data.touchID !== 'boolean' ||
        typeof data.allowAI !== 'boolean' ||
        typeof data.salt !== 'string' ||
        !/^[a-f0-9]{32}$/.test(data.salt) ||
        typeof data.verifier !== 'string' ||
        !/^[a-f0-9]{64}$/.test(data.verifier) ||
        !Number.isSafeInteger(data.failures) ||
        data.failures < 0 ||
        !Number.isSafeInteger(data.retryAt) ||
        data.retryAt < 0
      )
        throw new Error();
      this.saved = { ...data, ...lockTiming(data) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        this.damaged = true;
    }
    this.locked = !!this.saved || this.damaged;
  }

  state(): BrowserLockState {
    return {
      ...lockTiming(this.saved ?? {}),
      enabled: !!this.saved || this.damaged,
      locked: this.locked,
      touchAvailable: this.biometric.available(),
      touchID: !!this.saved?.touchID,
      allowAI: !!this.saved?.allowAI,
      ...(this.damaged
        ? {
            error:
              'Browser lock settings are unreadable. Restore them from a backup.',
          }
        : {}),
    };
  }

  lock() {
    this.revision++;
    if (this.saved || this.damaged) {
      this.locked = true;
      this.changed(this.state());
    }
  }

  private persist(value: Protection) {
    writePrivateFile(this.file, JSON.stringify(value));
    this.saved = value;
  }

  async request(
    request: BrowserLockRequest,
    live: () => boolean,
  ): Promise<BrowserLockState> {
    if (!live()) throw new Error('The window is no longer active.');
    if (request.action === 'status') return this.state();
    if (request.action === 'lock') {
      this.lock();
      return this.state();
    }
    if (this.damaged) throw new Error(this.state().error);
    if (this.busy) throw new Error('Authentication is already in progress.');
    const unlocking = request.action === 'unlock' || request.action === 'touch';
    if (unlocking !== this.locked)
      throw new Error('Browser lock state changed.');
    const revision = this.revision;
    const check = () => {
      if (this.revision !== revision || !live())
        throw new Error('Please try again.');
    };
    this.busy = true;
    try {
      const saved = this.saved;
      if (request.action === 'touch') {
        if (!saved?.touchID || !this.biometric.available())
          throw new Error('Touch ID is unavailable.');
        try {
          await this.biometric.prompt();
        } catch {
          throw new Error('Touch ID cancelled. Try again.');
        }
        check();
      } else if (saved) {
        const seconds = Math.ceil((saved.retryAt - Date.now()) / 1000);
        if (seconds > 0) throw new Error(`Try again in ${seconds} seconds.`);
        if (!('passcode' in request) || !validPasscode(request.passcode))
          throw new Error('Enter your current passcode.');
        const key = await derive(request.passcode, saved.salt);
        check();
        if (!timingSafeEqual(key, Buffer.from(saved.verifier, 'hex'))) {
          const failures = saved.failures + 1;
          const delay =
            failures < 5 ? 0 : Math.min(300, 5 * 2 ** (failures - 5));
          this.persist({
            ...saved,
            failures,
            retryAt: Date.now() + delay * 1000,
          });
          throw new Error(
            delay
              ? `Incorrect passcode. Try again in ${delay} seconds.`
              : 'Incorrect passcode.',
          );
        }
      }
      if (unlocking && saved) {
        if (saved.failures) this.persist({ ...saved, failures: 0, retryAt: 0 });
        this.locked = false;
      } else if (request.action === 'disable' && saved) {
        fs.unlinkSync(this.file);
        this.saved = undefined;
      } else if (request.action === 'save') {
        if (
          typeof request.allowAI !== 'boolean' ||
          typeof request.touchID !== 'boolean'
        )
          throw new Error('Invalid lock settings.');
        if (request.touchID && !this.biometric.available())
          throw new Error('Touch ID is unavailable.');
        let salt = saved?.salt;
        let verifier = saved?.verifier;
        if (!saved || request.next !== undefined) {
          if (!validPasscode(request.next))
            throw new Error('Use 6 to 128 characters for your passcode.');
          salt = randomBytes(16).toString('hex');
          verifier = (await derive(request.next, salt)).toString('hex');
          check();
        }
        if (!salt || !verifier) throw new Error('A passcode is required.');
        this.persist({
          ...lockTiming({ ...saved, ...request }),
          version: 1,
          salt,
          verifier,
          failures: 0,
          retryAt: 0,
          allowAI: request.allowAI,
          touchID: request.touchID,
        });
      } else throw new Error('Invalid lock request.');
      this.revision++;
      const state = this.state();
      this.changed(state);
      return state;
    } finally {
      this.busy = false;
    }
  }
}
