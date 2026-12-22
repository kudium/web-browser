export interface AIHookHint {
  tabId?: string;
  origin?: string;
  id: string;
  name: string;
  global?: boolean;
  editing?: boolean;
  inactive?: boolean;
  path?: string;
}

export interface HookEditingStatus {
  tabId: string;
  sessionId: string;
  name: string;
  agent: string;
  revision: number;
  original: boolean;
  dirty: boolean;
  undo: boolean;
  redo: boolean;
  picking: boolean;
  selector?: string;
  busy: boolean;
  prepared: boolean;
}
export type HookControl =
  | 'original'
  | 'restore'
  | 'undo'
  | 'redo'
  | 'pick'
  | 'save'
  | 'discard'
  | 'publish'
  | 'capture';
export class HookTimeline<T> {
  private list: T[];
  private index = 0;
  revision = 0;
  original = false;
  constructor(base: T) {
    this.list = [base];
  }
  get draft() {
    return this.list[this.index];
  }
  get dirty() {
    return this.index > 0;
  }
  get redo() {
    return this.index < this.list.length - 1;
  }
  add(next: T) {
    this.list.splice(this.index + 1);
    this.list.push(next);
    if (this.list.length > 21) this.list.splice(1, 1);
    this.index = this.list.length - 1;
    this.original = false;
    this.revision++;
  }
  move(action: 'original' | 'restore' | 'undo' | 'redo') {
    if ((action === 'undo' && !this.dirty) || (action === 'redo' && !this.redo))
      throw Error('No more revisions.');
    if (action === 'undo') this.index--;
    if (action === 'redo') this.index++;
    this.original = action === 'original';
    this.revision++;
  }
  saved(value: T) {
    this.list = [value];
    this.index = 0;
    this.original = false;
    this.revision++;
  }
}
