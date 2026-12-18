import { projectFolderAccessNotice } from '../browser/developerProject';
import fs from 'fs';
import path from 'path';
import type { IApp } from '../types';
import { aiGroupId } from '../browser/aiGroups';
import {
  diffWorkspaceManifest,
  workspaceDiffEmpty,
  WORKSPACE_MANIFEST_FILE,
  WorkspaceManifest,
} from '../browser/workspaceManifest';
import {
  linkedProjectFolder,
  linkedProjectFolders,
  onProjectChanged,
} from './developerProject';
import {
  onProjectScriptsChanged,
  restoreMissingProjectScripts,
} from './projectScripts';
import { onSiteSettingsChanged } from './siteSettings';
import {
  getBrowserPreferences,
  onBrowserPreferencesChanged,
} from './preferences';
import {
  onWorkspaceManifestWritten,
  readWorkspaceManifest,
  serializeWorkspaceManifest,
  invalidateWorkspaceManifest,
  writeWorkspaceManifest,
} from './workspaceManifest';
import { workspaceFromBrowser } from './workspaceBrowserState';
import {
  projectTerminalDefinitions,
  onProjectTerminalsChanged,
  setProjectTerminalReviewPending,
} from './projectTerminal';

/** One writer for the shared browser model, driven by mutations rather than polling. */
export class ProjectWorkspaceSync {
  private fingerprints = new Map<string, string>();
  private baselines = new Map<
    string,
    { folder: string; contents: string; needsReview?: boolean }
  >();
  private dirty = new Set<string>();
  private paused = new Map<string, number>();
  private accepted = new Set<string>();
  private notices = new Map<string, string>();
  private timer?: ReturnType<typeof setTimeout>;
  private listeners = new Set<() => void>();
  private off: (() => void)[];
  private fileWatches = new Map<
    string,
    {
      keys: Set<string>;
      close: () => void;
      timer?: ReturnType<typeof setTimeout>;
    }
  >();
  private external = new Set<string>();
  private watchedGroups?: string;

  constructor(private tabs: () => IApp[]) {
    this.off = [
      onProjectChanged((key) => {
        this.baselines.delete(key);
        this.accepted.add(key);
        this.mark(key);
        this.watchedGroups = undefined;
        this.refresh();
      }),
      onProjectScriptsChanged(() => this.markAll()),
      onSiteSettingsChanged(() => this.markAll()),
      onProjectTerminalsChanged((key) => this.mark(key)),
      onBrowserPreferencesChanged(() => this.markAll()),
      onWorkspaceManifestWritten((folder, manifest) => {
        for (const [key, baseline] of this.baselines)
          if (baseline.folder === folder && !this.external.has(key))
            this.baselines.set(key, {
              folder,
              contents: serializeWorkspaceManifest(manifest),
            });
      }),
    ];
  }

  previousManifest(key: string): WorkspaceManifest | undefined {
    const contents = this.baselines.get(key)?.contents;
    try {
      return contents ? JSON.parse(contents) : undefined;
    } catch {
      return undefined;
    }
  }

  pending(key: string) {
    return this.external.has(key) || !!this.baselines.get(key)?.needsReview;
  }

  inspectFile(key: string) {
    const baseline = this.baselines.get(key);
    if (!baseline) return;
    let file: WorkspaceManifest | undefined;
    try {
      file = readWorkspaceManifest(baseline.folder);
    } catch {
      this.external.add(key);
      setProjectTerminalReviewPending(key, baseline.folder, this, true);
      return;
    }
    const contents = file ? serializeWorkspaceManifest(file) : '';
    if (contents === baseline.contents) return;
    const { project: _before, ...previous } = this.previousManifest(key) || {
      version: 1,
    };
    const { project: _after, ...next } = file || { version: 1 };
    if (file && JSON.stringify(previous) === JSON.stringify(next))
      this.baselines.set(key, { ...baseline, contents });
    else {
      this.external.add(key);
      setProjectTerminalReviewPending(key, baseline.folder, this, true);
    }
  }

  accept(key: string, folder: string, manifest: WorkspaceManifest) {
    const contents = serializeWorkspaceManifest(manifest);
    if (
      serializeWorkspaceManifest(
        readWorkspaceManifest(folder) || { version: 1 },
      ) !== contents
    )
      throw new Error(
        'The configuration changed during review. Review it again.',
      );
    this.baselines.set(key, { folder, contents });
    this.external.delete(key);
    setProjectTerminalReviewPending(key, folder, this, false);
    this.notices.delete(key);
    this.listeners.forEach((listener) => listener());
  }

  private watchFiles(groups: Map<string, IApp[]>) {
    const signature = [...groups.keys()].sort().join('\0');
    if (signature === this.watchedGroups) return;
    this.watchedGroups = signature;
    const folders = new Map<string, Set<string>>();
    const linked = linkedProjectFolders();
    for (const key of groups.keys()) {
      const folder = linked[key];
      if (folder) {
        const keys = folders.get(folder) || new Set<string>();
        keys.add(key);
        folders.set(folder, keys);
      }
    }
    for (const [folder, watched] of this.fileWatches)
      if (!folders.has(folder)) {
        watched.close();
        if (watched.timer) clearTimeout(watched.timer);
        this.fileWatches.delete(folder);
      }
    for (const [folder, keys] of folders) {
      const hit = this.fileWatches.get(folder);
      if (hit) {
        hit.keys = keys;
        continue;
      }
      try {
        const watched = {
          keys,
          close: () => {},
          timer: undefined as ReturnType<typeof setTimeout> | undefined,
        };
        const watcher = fs.watch(folder, (_event, filename) => {
          if (
            filename &&
            path.basename(String(filename)) !== WORKSPACE_MANIFEST_FILE
          )
            return;
          if (watched.timer) clearTimeout(watched.timer);
          watched.timer = setTimeout(() => {
            watched.timer = undefined;
            invalidateWorkspaceManifest(folder);
            let file: WorkspaceManifest | undefined;
            try {
              file = readWorkspaceManifest(folder);
            } catch {
              /* Diagnostics are reported by the project reader. */
            }
            let changed = false;
            for (const key of watched.keys) {
              const baseline = this.baselines.get(key);
              if (!baseline) continue;
              if (
                file &&
                serializeWorkspaceManifest(file) === baseline.contents
              ) {
                if (this.external.delete(key)) {
                  setProjectTerminalReviewPending(key, folder, this, false);
                  this.notices.delete(key);
                  changed = true;
                }
                continue;
              }
              changed = true;
              if (file) {
                const previous = this.previousManifest(key);
                const { project: _previousProject, ...before } = previous || {
                  version: 1,
                };
                const { project: _nextProject, ...after } = file;
                if (JSON.stringify(before) === JSON.stringify(after)) {
                  this.baselines.set(key, {
                    ...baseline,
                    folder,
                    contents: serializeWorkspaceManifest(file),
                  });
                  this.external.delete(key);
                  setProjectTerminalReviewPending(key, folder, this, false);
                } else {
                  this.external.add(key);
                  setProjectTerminalReviewPending(key, folder, this, true);
                }
              } else {
                this.external.add(key);
                setProjectTerminalReviewPending(key, folder, this, true);
              }
            }
            if (changed) this.listeners.forEach((listener) => listener());
          }, 150);
          watched.timer.unref?.();
        });
        watcher.on('error', () =>
          this.listeners.forEach((listener) => listener()),
        );
        watched.close = () => watcher.close();
        this.fileWatches.set(folder, watched);
      } catch {
        /* Unavailable folders retain the existing project diagnostics. */
      }
    }
  }

  onNotice(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  notice(key: string) {
    return this.notices.get(key);
  }

  suspend(key: string) {
    this.paused.set(key, (this.paused.get(key) || 0) + 1);
    return () => {
      const count = (this.paused.get(key) || 1) - 1;
      if (count) this.paused.set(key, count);
      else this.paused.delete(key);
      this.schedule();
    };
  }

  refresh() {
    const groups = new Map<string, IApp[]>();
    this.tabs()
      .filter((tab) => !tab.archived)
      .forEach((tab) => {
        const key = aiGroupId(tab);
        let members = groups.get(key);
        if (!members) {
          members = [];
          groups.set(key, members);
        }
        members.push(tab);
      });
    this.watchFiles(groups);
    for (const [key, members] of groups) {
      const next = JSON.stringify(
        members.map((tab) => [
          tab.id,
          tab.url,
          tab.name,
          tab.customName,
          tab.sessionName,
          tab.sessionSlug,
          tab.groupDisplay,
          tab.sessionMode,
          tab.sessionHomeURL,
          tab.sessionIconEmoji,
          tab.tabDefaultURL,
          tab.tabPinned,
          tab.aiTrusted,
        ]),
      );
      if (this.fingerprints.get(key) === next) continue;
      this.fingerprints.set(key, next);
      this.mark(key);
    }
    for (const key of this.fingerprints.keys())
      if (!groups.has(key)) {
        // Keep the baseline so an archived group resumes saving when reopened
        // instead of being treated as a fresh link that needs review.
        this.fingerprints.delete(key);
        this.dirty.delete(key);
      }
  }

  private markAll() {
    for (const key of this.fingerprints.keys()) this.mark(key);
  }
  private mark(key: string) {
    this.dirty.add(key);
    this.schedule();
  }
  private schedule() {
    if (this.timer || ![...this.dirty].some((key) => !this.paused.has(key)))
      return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.flush();
    }, 500);
    this.timer.unref?.();
  }

  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    if (!getBrowserPreferences().writeBrowserInstructions) return;
    const tabs = this.tabs().filter((tab) => !tab.archived);
    for (const key of [...this.dirty]) {
      if (this.paused.has(key) || !tabs.some((tab) => aiGroupId(tab) === key))
        continue;
      this.dirty.delete(key);
      try {
        const folder = linkedProjectFolder(key);
        if (!folder) {
          this.baselines.delete(key);
          continue;
        }
        const file = readWorkspaceManifest(folder);
        const contents = file ? serializeWorkspaceManifest(file) : '';
        const baseline = this.baselines.get(key);
        if (!baseline && file)
          restoreMissingProjectScripts(key, folder, file.scripts || []);
        const accepted = this.accepted.delete(key);
        if (!baseline || baseline.folder !== folder) {
          const needsReview =
            !!file &&
            !accepted &&
            !workspaceDiffEmpty(
              diffWorkspaceManifest(
                workspaceFromBrowser(tabs, key, folder, file),
                file,
              ),
            );
          this.baselines.set(key, { folder, contents, needsReview });
          if (needsReview)
            throw new Error(
              'The saved project setup differs from this browser. Link the folder again to review it before saving browser changes.',
            );
          // Opening a browser must not replace a team's existing project setup.
          if (file && !accepted) continue;
        } else if (baseline.needsReview || baseline.contents !== contents) {
          throw new Error(
            'The configuration changed outside Kudium. Link the folder again to review it before saving browser changes.',
          );
        }
        const manifest = workspaceFromBrowser(tabs, key, folder, file);
        const terminals = projectTerminalDefinitions(key);
        if (terminals !== undefined) manifest.terminals = terminals;
        writeWorkspaceManifest(folder, manifest);
        this.baselines.set(key, {
          folder,
          contents: serializeWorkspaceManifest(manifest),
        });
        if (this.notices.delete(key))
          this.listeners.forEach((listener) => listener());
      } catch (error) {
        const denied = ['EPERM', 'EACCES'].includes(
          (error as NodeJS.ErrnoException).code || '',
        );
        const notice = denied
          ? projectFolderAccessNotice(process.platform === 'darwin')
          : `Could not save kudium.workspace.json: ${(error as Error).message}`;
        if (this.notices.get(key) !== notice) {
          this.notices.set(key, notice);
          this.listeners.forEach((listener) => listener());
        }
      }
    }
  }

  dispose() {
    this.fileWatches.forEach((watched, folder) => {
      watched.close();
      watched.keys.forEach((key) =>
        setProjectTerminalReviewPending(key, folder, this, false),
      );
      if (watched.timer) clearTimeout(watched.timer);
    });
    this.fileWatches.clear();
    this.flush();
    if (this.timer) clearTimeout(this.timer);
    this.off.forEach((off) => off());
    this.listeners.clear();
  }
}
