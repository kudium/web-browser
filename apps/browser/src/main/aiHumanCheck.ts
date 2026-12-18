import type { WebContents } from 'electron';
import type { AIEvent, AITool } from '../browser/ai';
import { detectAIChallenges, isChallengeProviderOrigin, type AIChallenge } from '../browser/aiChallenges';
import { executeAIPageProtocol } from './aiFrames';
import type { AITabStateAccess, createAITabState } from './aiTabState';

export interface AIHumanCheckDependencies {
  access: Pick<AITabStateAccess, 'contents'>;
  aiTabLink: ReturnType<typeof createAITabState>['aiTabLink'];
  emit: (event: AIEvent) => void;
  controllers: { isStopped: (id: string) => boolean; resumeSession: (id: string) => unknown };
  resumeFromBanner: () => void;
  humanControl: () => boolean;
  controlRevision: () => number;
}

/** Report, hand off and watch human checks. The AI never clicks or solves them. */
export function createAIHumanChecks({
  access,
  aiTabLink,
  emit,
  controllers,
  resumeFromBanner,
  humanControl,
  controlRevision,
}: AIHumanCheckDependencies) {
  /** Page loads can land on a human check; say so with the receipt instead of on the next read. */
  const reportHumanCheck = async (name: AITool, tabId: string | undefined, result: any, signal: AbortSignal) => {
    if (!['navigate', 'back', 'forward', 'reload', 'new_tab'].includes(name) || !result || typeof result !== 'object' || Array.isArray(result) || result.verification)
      return result;
    const target = name === 'new_tab' && typeof result.tabId === 'string' ? result.tabId : tabId;
    const contents = target ? access.contents(target) : undefined;
    if (!contents || contents.isDestroyed()) return result;
    const verification = await pendingChallenge(contents, signal);
    return verification ? { ...result, verification, tabLink: aiTabLink(target) } : result;
  };
  /**
   * After a hand-off for a human check, move keyboard focus to the check so
   * a keyboard or VoiceOver user can answer it, then give control back once
   * it clears. The AI never clicks or solves the check itself.
   */
  const providerChallengeFrame = (contents: WebContents) => {
    try {
      return contents.mainFrame.framesInSubtree.some((frame) => isChallengeProviderOrigin(frame.origin));
    } catch {
      return false;
    }
  };
  const watchHumanCheck = (contents: WebContents, revision: number, ownerId?: string) => {
    const watching = new AbortController();
    const started = Date.now();
    let cleared = 0;
    const standDown = (text: string) => {
      watching.abort();
      emit({ type: 'status', text });
    };
    const tick = async () => {
      if (!humanControl() || controlRevision() !== revision || contents.isDestroyed()) {
        watching.abort();
        return;
      }
      if (Date.now() - started > 10 * 60_000) {
        standDown('Still waiting on the human check. Choose Resume when you are done.');
        return;
      }
      // Typing in the page means the person is doing more than the check (a
      // code, a password); leave resuming to them.
      const typing = await executeAIPageProtocol(
        contents,
        `(() => { const active = document.activeElement; return !!active && active.tagName !== 'IFRAME' && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)); })()`,
        watching.signal
      ).catch(() => false);
      if (!humanControl() || controlRevision() !== revision) return;
      if (typing) {
        standDown('Choose Resume when you are done.');
        return;
      }
      const waiting = await pendingChallenge(contents, watching.signal);
      if (!humanControl() || controlRevision() !== revision) return;
      cleared = waiting ? 0 : cleared + 1;
      // Two clear reads in a row, so a reloading widget is not mistaken for success.
      if (cleared >= 2) {
        watching.abort();
        emit({ type: 'status', text: 'Human check complete. Resuming…' });
        // Completing the check is the person's go-ahead for the AI that asked.
        if (ownerId && controllers.isStopped(ownerId)) controllers.resumeSession(ownerId);
        resumeFromBanner();
        return;
      }
      setTimeout(tick, 1000);
    };
    setTimeout(tick, 1000);
  };
  /** A waiting human check on the tab, read in at most 300 ms; never solved or clicked. */
  const pendingChallenge = async (contents: WebContents, signal: AbortSignal) => {
    const reading = new AbortController();
    const stop = () => reading.abort();
    signal.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, 300);
    try {
      return await executeAIPageProtocol(contents, `(${detectAIChallenges.toString()})()`, reading.signal) as AIChallenge & { count: number } | undefined;
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
  };
  return { reportHumanCheck, providerChallengeFrame, watchHumanCheck, pendingChallenge };
}
