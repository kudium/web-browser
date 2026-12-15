/** One cancellable deadline. No intervals or work while waiting. */
export class DeadlineTimer {
  private timer?: ReturnType<typeof setTimeout>;
  private deadline?: number;
  private callback?: () => void;
  constructor(private now = Date.now) {}
  schedule(deadline: number | undefined, callback?: () => void) {
    if (this.timer !== undefined && this.deadline === deadline) {
      this.callback = callback;
      return;
    }
    this.cancel();
    this.callback = callback;
    if (deadline === undefined) return;
    this.deadline = deadline;
    this.timer = setTimeout(
      () => {
        this.timer = undefined;
        this.deadline = undefined;
        const deliver = this.callback;
        this.callback = undefined;
        deliver?.();
      },
      Math.max(1, Math.min(2147483647, deadline - this.now())),
    );
    this.timer.unref?.();
  }
  cancel() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.deadline = undefined;
    this.callback = undefined;
  }
}
