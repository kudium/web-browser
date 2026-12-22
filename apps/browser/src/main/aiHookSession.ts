import { isDeepStrictEqual } from 'node:util';
import { randomUUID } from 'crypto';
import type { WebContents } from 'electron';
import {
  hookMatchesPath,
  hookMatchesWebsite,
  emptyDeveloperConfig,
  type SiteHook,
} from '../browser/siteDeveloper';
import {
  HookTimeline,
  type HookEditingStatus,
  type HookControl,
} from '../browser/hookSession';
import { aiToolParameters } from '../browser/aiToolSchemas';
import { siteHookSchema, validateHookSchema } from '../browser/aiHookSchemas';
import { assertDeveloperSources } from '../browser/hookValidation';
import {
  hookConfigHash,
  hookConfigDiff,
  mergeAuthoredHooks,
} from './hookReview';
import { watchAITabDocument } from './aiTabs';
import { hookNotifications } from './hookNotifications';
import { getSiteSettings, updateSiteSettings } from './siteSettings';
import { developerState, liveHookRuntime } from './siteDeveloper';
import { editingPanels } from './hookPanels';
import { captureHook, pickElement, type Shot } from './hookSessionMedia';
import { hookPublisher } from './hookMarketplace';
import {
  prepareHookPublication,
  publishPrepared,
  type HookPublication,
} from './hookSessionPublish';
import type { BrowserDialogOptions } from './dialogs';

type Binding = {
  owner: object;
  agent: string;
  tabId: string;
  profile: string;
  groupId: string;
  scope?: string;
  contents: WebContents;
  changed: () => void;
  privateMode: boolean;
  valid: () => boolean;
  review: (
    options: BrowserDialogOptions,
  ) => Promise<{ response: number; checkboxChecked?: boolean }>;
};
type Input = Record<string, any>;
function source(h?: SiteHook) {
  if (!h) return;
  const { installed, publication, updatedAt, ...editable } = h;
  return Object.fromEntries(
    Object.entries(editable).filter(([, value]) => value !== undefined),
  );
}
function settings(b: Binding, origin: string) {
  return getSiteSettings(b.profile, origin).developer || emptyDeveloperConfig;
}

class Edit {
  readonly id = randomUUID();
  readonly url = this.b.contents.getURL();
  readonly origin = new URL(this.url).origin;
  base = settings(this.b, this.origin);
  timeline = new HookTimeline(this.base.hooks?.find((h) => h.id === this.key));
  runtime: ReturnType<typeof liveHookRuntime>;
  shots = new Map<string, Shot>();
  before?: Shot;
  plan?: HookPublication;
  busy = false;
  ended = false;
  controller = new AbortController();
  selector?: string;
  cancelPick?: () => void;
  timer?: NodeJS.Timeout;
  constructor(
    readonly b: Binding,
    readonly key: string,
    readonly emit: () => void,
    readonly remove: () => void,
  ) {
    this.runtime = liveHookRuntime(b.contents, key, () => this.stop());
    b.contents.once('destroyed', this.stop);
    this.touch();
  }
  touch() {
    clearTimeout(this.timer);
    this.timer = setTimeout(this.stop, 30 * 60 * 1000);
    this.timer.unref();
  }
  stop = () => {
    if (this.ended) return;
    this.ended = true;
    clearTimeout(this.timer);
    this.b.contents.removeListener('destroyed', this.stop);
    this.controller.abort();
    this.cancelPick?.();
    this.remove();
    try {
      this.runtime.close();
    } finally {
      this.emit();
    }
  };
  status(): HookEditingStatus {
    const t = this.timeline;
    return {
      sessionId: this.id,
      tabId: this.b.tabId,
      name: t.draft?.name || this.key,
      agent: this.b.agent,
      revision: t.revision,
      dirty: t.dirty,
      undo: t.dirty,
      redo: t.redo,
      original: t.original,
      busy: this.busy,
      picking: !!this.cancelPick,
      selector: this.selector,
      prepared: !!this.plan,
    };
  }
  check() {
    if (
      this.ended ||
      this.b.contents.isDestroyed() ||
      this.b.contents.getURL() !== this.url ||
      !this.b.valid() ||
      hookConfigHash(settings(this.b, this.origin)) !==
        hookConfigHash(this.base)
    ) {
      this.stop();
      throw Error(
        'Tab, permissions or saved hook changed. Start a new session.',
      );
    }
  }
  redact(value: string) {
    return hookNotifications().redact(value, {
      ...this.b,
      origin: this.origin,
      config: this.base,
    });
  }
  inspect() {
    const state = developerState(this.b.contents, this.origin);
    const h = this.timeline.draft;
    const editable = source(h);
    if (
      editable &&
      this.redact(JSON.stringify(editable)) !== JSON.stringify(editable)
    )
      throw Error('Review protected values in the hook editor.');
    return {
      ...this.status(),
      origin: this.origin,
      hookId: this.key,
      hook: editable,
      publication: h?.publication,
      panels: editingPanels(this.b.contents, this.key).map(
        ({ view, ...panel }) => ({ ...panel, visible: !!view }),
      ),
      runtime: state.hookStatuses?.[this.key] || 'waiting',
      logs: state.logs
        .filter((l) => l.hookId === this.key)
        .slice(-10)
        .map((l) => ({ ...l, message: this.redact(l.message).slice(0, 600) })),
      screenshots: [...this.shots].map(([id, s]) => ({
        id,
        width: s.width,
        height: s.height,
      })),
      proposal: this.plan?.summary,
    };
  }
  config(h: SiteHook) {
    const next = mergeAuthoredHooks(this.base, {
      ...this.base,
      enabled: true,
      hooks: [h],
    });
    assertDeveloperSources(next);
    return next;
  }
  write(h: SiteHook, enabled = true) {
    const next = { ...this.config(h), enabled };
    this.runtime.commit(() =>
      updateSiteSettings(this.b.profile, this.origin, { developer: next }),
    );
    this.base = settings(this.b, this.origin);
    const saved = this.base.hooks?.find((item) => item.id === this.key);
    if (
      !saved ||
      !isDeepStrictEqual(source(saved), source(h)) ||
      !isDeepStrictEqual(saved.publication, h.publication) ||
      this.base.enabled !== enabled
    )
      throw Error('Saved hook did not match the reviewed draft.');
    this.timeline.saved(saved);
    this.plan = undefined;
    this.b.changed();
  }
  async run(args: Input, signal: AbortSignal, guard: () => void) {
    const action = args.sessionAction,
      t = this.timeline,
      contents = this.b.contents;
    const check = () => {
      signal.throwIfAborted();
      guard();
      this.check();
    };
    check();
    if (action === 'inspect') return this.inspect();
    if (args.sessionId !== this.id)
      throw Error('Inspect the current session first.');
    if (action === 'discard') {
      this.stop();
      return { discarded: true };
    }
    if (this.busy || args.revision !== t.revision)
      throw Error('Busy or stale revision. Inspect this session first.');
    this.busy = true;
    this.emit();
    this.touch();
    const abort = AbortSignal.any([this.controller.signal, signal]);
    const review = async (
      message: string,
      detail: string,
      button: string,
      extra: Partial<BrowserDialogOptions> = {},
    ) => {
      const answer = await this.b.review({
        type: 'question',
        message,
        detail,
        buttons: ['Cancel', button],
        defaultId: 0,
        cancelId: 0,
        signal: abort,
        ...extra,
      });
      check();
      if (
        answer.response !== 1 ||
        (extra.checkboxLabel && !answer.checkboxChecked)
      )
        throw Error(
          'User declined review or did not confirm rights. Do not retry.',
        );
    };
    try {
      if (action !== 'publish') this.plan = undefined;
      if (action === 'pick') {
        if (this.cancelPick) {
          this.cancelPick();
          this.cancelPick = undefined;
        } else {
          this.selector = undefined;
          const stop = pickElement(contents, (value) => {
            if (this.ended || stop !== this.cancelPick) return;
            this.selector = value;
            this.cancelPick = undefined;
            this.emit();
          });
          this.cancelPick = stop;
        }
      } else if (action === 'preview') {
        validateHookSchema(siteHookSchema, args.hook);
        const h: SiteHook = args.hook;
        if (!h.after.trim() && !h.css.trim() && !h.before.trim())
          throw Error('Use test_hook for action-only changes.');
        if (
          h.id !== this.key ||
          !h.enabled ||
          !hookMatchesPath(h.path, this.url) ||
          !hookMatchesWebsite(h, this.url)
        )
          throw Error(
            'Preview requires the selected hook enabled on this page.',
          );
        const next = this.config(h);
        const draft = next.hooks!.find((item) => item.id === this.key)!;
        if ((t.draft?.before || '') !== draft.before)
          throw Error(
            'Before-load changes require test_hook in an isolated page.',
          );
        if (
          ((!this.base.enabled || !t.draft?.enabled) && draft.after) ||
          (t.draft?.after || '') !== draft.after ||
          /url\s*\(|@import|image-set|\\/i.test(draft.css)
        )
          await review(
            'Run this revision on the active page?',
            this.origin +
              '\nScripts can read or change this signed-in page and make network requests. Discard cannot reverse external effects.',
            'Run preview',
            {
              technicalDetail: hookConfigDiff(
                t.draft ? this.config(t.draft) : this.base,
                next,
              ),
              technicalDetailLabel: 'Review changes',
            },
          );
        this.runtime.change(draft);
        t.add(draft);
      } else if (['original', 'restore', 'undo', 'redo'].includes(action)) {
        t.move(action);
        this.runtime.change(t.original || !t.dirty ? undefined : t.draft);
      } else if (action === 'capture') {
        const image = await captureHook(
          contents,
          this.key,
          args.captureOptions || {},
          this.before,
        );
        check();
        await review(
          'Keep this screenshot for the listing?',
          args.fromToolbar
            ? 'Saved locally for this session. Check for private information.'
            : 'The assistant receives this preview. Check for private information before sharing. Publishing requires separate approval.',
          args.fromToolbar ? 'Keep screenshot' : 'Share preview',
          { hookPreviews: [image.preview] },
        );
        if (
          (t.original || !t.dirty) &&
          (!args.captureOptions?.view || args.captureOptions.view === 'page')
        )
          this.before = image;
        if (this.shots.size >= 6) this.shots.delete([...this.shots.keys()][0]);
        const id = randomUUID();
        this.shots.set(id, image);
        return {
          id,
          width: image.width,
          height: image.height,
          uploaded: false,
          revision: t.revision,
          ...(!args.fromToolbar
            ? { mimeType: 'image/jpeg', data: image.preview.split(',')[1] }
            : {}),
        };
      } else if (action === 'save') {
        if (!t.dirty || t.original || !t.draft)
          throw Error('Show the changed preview first.');
        const next = this.config(t.draft);
        await review(
          'Save ' + t.draft.name + '?',
          this.origin +
            ' · ' +
            t.draft.path +
            '\nTurns on site hooks for groups sharing this login, including other enabled hooks on this site. Reload other open tabs to apply the change.',
          'Save hook',
          {
            technicalDetail: hookConfigDiff(this.base, next),
            technicalDetailLabel: 'Review changes',
          },
        );
        this.write(t.draft);
        return {
          ...this.status(),
          busy: false,
          capability: 'website_hook',
          status: 'saved',
          saved: true,
          verified: true,
          configurationVerified: true,
          runtimeVerified: false,
          needsReload: false,
          configHash: hookConfigHash(this.base),
        };
      } else if (action === 'prepare' || action === 'publish') {
        if (this.b.privateMode || !t.draft || t.dirty || t.original)
          throw Error('Use a saved hook in a regular tab.');
        if (action === 'prepare') {
          const requested = args.publication?.account;
          const alternate =
            requested &&
            requested.toLowerCase() !==
              hookPublisher().account?.email?.toLowerCase();
          if (alternate)
            await review(
              'Use another marketplace account?',
              'Check the signed-in marketplace login for ' +
                requested +
                ' in this tab group. Your Sync account will stay unchanged.',
              'Check account',
            );
          const plan = await prepareHookPublication(
            t.draft,
            this.origin,
            args.publication || {},
            this.shots,
            abort,
            alternate ? contents.session : undefined,
          );
          check();
          this.plan = plan;
          return {
            sessionId: this.id,
            revision: t.revision,
            prepared: true,
            ...plan.summary,
          };
        }
        const plan = this.plan;
        if (!plan) throw Error('Prepare and review a listing first.');
        this.plan = undefined;
        await review(
          'Publish ' + plan.pkg.name + ' publicly?',
          [
            'Account: ' + plan.email,
            plan.id
              ? 'Update ' + plan.id + ' to version ' + plan.summary.version
              : 'New listing',
            plan.pkg.license +
              ' · ' +
              plan.pkg.sites.map((s) => s.host).join(', ') +
              ' ' +
              plan.pkg.path,
            plan.pkg.description,
            'Changes: ' + plan.summary.changes,
            plan.pictures
              ? 'Replace screenshots: ' + plan.pictures.length
              : 'Keep existing screenshots',
          ].join('\n'),
          'Publish',
          {
            technicalDetailLabel: 'Public package',
            technicalDetail: JSON.stringify(plan.pkg, null, 2),
            hookPreviews: plan.pictures?.map((s) => s.preview),
            checkboxLabel:
              'I have the right to share this code under ' +
              plan.pkg.license +
              ' and publish the selected images.',
          },
        );
        const result = await publishPrepared(plan, abort, check);
        try {
          check();
          this.write(
            {
              ...t.draft,
              publication: {
                id: result.id,
                version: result.version,
                description: plan.pkg.description,
                license: plan.pkg.license,
              },
            },
            this.base.enabled,
          );
        } catch {
          return { ...result, localLinkSaved: false };
        }
        return { ...result, localLinkSaved: true, revision: t.revision };
      } else throw Error('Unknown session action.');
      return { ...this.status(), busy: false };
    } finally {
      this.busy = false;
      if (!this.ended) this.emit();
    }
  }
}

export class HookSessions {
  private sessions = new Map<string, Edit>();
  constructor(readonly notify: (states: HookEditingStatus[]) => void) {}
  context(owner: object, id?: string) {
    const edit = id && this.sessions.get(id);
    if (!edit || owner !== edit.b.owner || !edit.b.valid()) return;
    const { sessionId, tabId, revision, dirty, original } = edit.status();
    return { sessionId, tabId, revision, dirty, original, hookId: edit.key };
  }
  states() {
    return [...this.sessions.values()].map((e) => e.status());
  }
  emit = () => this.notify(this.states());
  stop(owner?: object) {
    for (const edit of this.sessions.values())
      if (!owner || owner === edit.b.owner) edit.stop();
  }
  control(id: string, action: HookControl, revision: number) {
    const edit = [...this.sessions.values()].find((e) => e.id === id);
    if (
      !edit ||
      ![
        'discard',
        'undo',
        'redo',
        'pick',
        'original',
        'restore',
        'save',
        'publish',
        'capture',
      ].includes(action)
    )
      throw Error('No active session.');
    return edit.run(
      { sessionId: id, sessionAction: action, revision, fromToolbar: true },
      new AbortController().signal,
      () => {},
    );
  }
  async execute(
    b: Binding,
    args: Input,
    signal: AbortSignal,
    guard: () => void,
  ) {
    validateHookSchema(aiToolParameters('hook_session'), args);
    const existing = this.sessions.get(b.tabId);
    if (existing) {
      if (existing.b.owner !== b.owner)
        throw Error('Another assistant is editing this tab.');
      if (args.sessionAction === 'start') {
        existing.check();
        if (args.hookId !== existing.key)
          throw Error('Finish the existing session first.');
        return existing.inspect();
      }
      return existing.run(args, signal, guard);
    }
    if (args.sessionAction === 'inspect') return { active: false };
    const key = args.hookId;
    if (
      args.sessionAction !== 'start' ||
      !key ||
      key.startsWith('global:') ||
      !args.reason
    )
      throw Error('Start with a named site hook ID and reason.');
    const url = b.contents.getURL(),
      origin = new URL(url).origin,
      base = settings(b, origin);
    const hook = base.hooks?.find((h) => h.id === key);
    const ctx = { ...b, origin, config: base };
    if (
      hook &&
      ['before', 'after', 'css'].some((k) => {
        const value = hook[k as 'after'];
        return hookNotifications().redact(value, ctx) !== value;
      })
    )
      throw Error('Edit protected values in Developer.');
    const document = watchAITabDocument(b.contents);
    try {
      const answer = await b.review({
        type: 'question',
        message: 'Preview changes to ' + (hook?.name || key) + ' on this tab?',
        detail:
          origin +
          '\n' +
          args.reason +
          '\nAllow temporary styling, element selection and inspection. Script changes, saving and publication require separate review. Navigation or Stop ends the session.',
        buttons: ['Cancel', 'Allow session'],
        defaultId: 0,
        cancelId: 0,
        signal,
      });
      guard();
      signal.throwIfAborted();
      if (answer.response !== 1) throw Error('User declined live editing.');
      if (
        document.changed() ||
        !b.valid() ||
        b.contents.isDestroyed() ||
        b.contents.getURL() !== url ||
        hookConfigHash(settings(b, origin)) !== hookConfigHash(base) ||
        this.sessions.has(b.tabId)
      )
        throw Error('Page or settings changed.');
      const edit = new Edit(b, key, this.emit, () =>
        this.sessions.delete(b.tabId),
      );
      try {
        const result = edit.inspect();
        this.sessions.set(b.tabId, edit);
        this.emit();
        return result;
      } catch (error) {
        edit.stop();
        throw error;
      }
    } finally {
      document.dispose();
    }
  }
}
