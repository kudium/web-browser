import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import { createInterface } from 'readline';
import { adbBinary, toolsPath } from './deviceSetup';
import os from 'os';

type Point = { x: number; y: number };
type Size = { width: number; height: number };

// One adb transport per selected device. The remote program is constant.
// Only bounded decimal coordinates cross stdin. Never send text or AI input.
const program = `
cmd input help 2>&1 | grep -q swipe || exit 1
wm size
echo READY
while read -r x y a b; do
  if [ -n "$a" ]; then
    cmd input swipe "$x" "$y" "$a" "$b" 100
  else
    cmd input tap "$x" "$y"
  fi
  echo "DONE $?"
done`;

export class AndroidInput {
  private ready = false;
  private closed = false;
  private size?: Size;
  private finish?: (ok: boolean) => void;
  private constructor(private child: ChildProcessWithoutNullStreams) {
    const stop = () => this.close();
    const timeout = setTimeout(stop, 2500);
    child.once('error', stop);
    child.once('exit', stop);
    child.stdin.on('error', stop);
    child.stderr.resume();
    createInterface({ input: child.stdout })
      .on('error', stop)
      .once('close', () => {
        clearTimeout(timeout);
        stop();
      })
      .on('line', (line) => {
        if (this.closed) return;
        if (!this.ready) {
          const size = /^(?:Physical|Override) size: (\d{1,5})x(\d{1,5})$/.exec(
            line,
          );
          if (size)
            this.size = { width: Number(size[1]), height: Number(size[2]) };
          if (line === 'READY') {
            clearTimeout(timeout);
            this.ready = true;
          }
        } else if (line === 'DONE 0') this.finish?.(true);
        else stop();
      });
  }
  static open(serial: string) {
    const adb = adbBinary();
    if (!adb || !/^[a-zA-Z0-9][\w.-]{1,127}$/.test(serial)) return;
    return new AndroidInput(
      spawn(adb, ['-s', serial, 'shell', '-T', program], {
        env: { HOME: os.homedir(), PATH: toolsPath, TMPDIR: os.tmpdir() },
      }),
    );
  }
  // wm size is in natural orientation. Only use dimensions that agree
  // with the displayed frame. Otherwise retain the SDK viewport check.
  viewport(frame?: Size) {
    if (!this.ready || !frame || !this.size) return;
    const { width, height } = this.size;
    return [this.size, { width: height, height: width }].find(
      (size) =>
        size.width > 1 &&
        size.height > 1 &&
        Math.abs((frame.width * size.height) / size.width - frame.height) <= 2,
    );
  }
  send(from: Point, to: Point | undefined, signal: AbortSignal) {
    signal.throwIfAborted();
    if (!this.ready) return;
    const coords = to ? [from.x, from.y, to.x, to.y] : [from.x, from.y];
    if (
      this.finish ||
      !coords.every((n) => Number.isSafeInteger(n) && n >= 0 && n < 65536)
    )
      throw Error('Invalid or overlapping Android gesture.');
    return new Promise<void>((resolve, reject) => {
      const cancel = () => this.close();
      const timer = setTimeout(cancel, 1500);
      this.finish = (ok) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        this.finish = undefined;
        if (ok) resolve();
        else
          reject(
            signal.reason ??
              Error(
                'Android input interrupted. Check the screen before trying again.',
              ),
          );
      };
      signal.addEventListener('abort', cancel, { once: true });
      this.child.stdin.write(coords.join(' ') + '\n');
    });
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.ready = false;
    this.finish?.(false);
    if (!this.child.killed) this.child.kill();
  }
}
