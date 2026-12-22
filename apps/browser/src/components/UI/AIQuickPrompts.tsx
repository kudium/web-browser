import type { AIHookHint } from '../../browser/hookSession';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpLeft,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Plus,
  SlidersHorizontal,
  Pencil,
  FileText,
  Languages,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { parseAISuggestions } from '../../browser/aiSuggestions';
import { splitAIRichResponse } from '../../browser/aiRichResponses';

type Hint = Pick<AIHookHint, 'name' | 'global' | 'editing'>;
type Prompt = { label: string; text: string; icon: LucideIcon; page?: boolean };
export function quickPrompts(reply: string, url: string, hooks: Hint[]) {
  const items: Prompt[] = [];
  const parsed = parseAISuggestions(reply);
  if (
    parsed.suggestions.length &&
    !splitAIRichResponse(parsed.text).some(
      (p) => p.type === 'openui' && /\bChoices\s*\(/.test(p.source),
    )
  ) {
    for (const text of parsed.suggestions)
      items.push({ label: text, text, icon: ArrowUpLeft });
  }
  const page = (label: string, text: string, icon: LucideIcon) =>
    items.push({ label, text, icon, page: true });
  if (/^https?:\/\//i.test(url)) {
    const hook = hooks[0];
    if (hook) {
      const multiple = hooks.length > 1;
      const target = hook.editing
        ? 'the current hook draft'
        : multiple
          ? 'the active hooks'
          : 'the active hook';
      page(
        multiple ? 'Manage ' + hooks.length + ' hooks' : 'Manage ' + hook.name,
        'Show me ' +
          target +
          ' on this page, what ' +
          (multiple ? 'they do' : 'it does') +
          ' and what I can change.',
        SlidersHorizontal,
      );
      page(
        'Edit hook',
        multiple
          ? 'List the active hooks on this page and ask me which one to edit.'
          : hook.global
            ? 'Help me edit the active global hook on this page. Ask what I want to change first.'
            : 'Help me edit ' +
              target +
              ' on this page. Ask what I want to change, then preview it before saving.',
        Pencil,
      );
    }
    page(
      'Create new hook',
      'Help me create a new hook for this page. Ask what I want it to do, then show a live preview.',
      Plus,
    );
    const path = url.split(/[?#]/)[0].replace(/^https?:\/\/[^/]+/i, '');
    if (/\/(pull|merge_requests)\/\d+\b/.test(path))
      page(
        'Review changes',
        'Review the changes on this page and highlight issues worth checking.',
        Sparkles,
      );
    else if (/\/(watch|videos?|episodes?|shorts)\b|[-/]episode-\d+/i.test(path))
      page(
        'Improve playback',
        'Suggest player and navigation improvements for this page that preserve important details.',
        Sparkles,
      );
    else if (/\/(products?|dp|item)\//i.test(path))
      page(
        'Compare options',
        'Compare the options, prices and trade-offs on this product page.',
        Sparkles,
      );
    else if (/\.pdf$/i.test(path))
      page(
        'Extract key points',
        'Extract the main findings from this document with page references.',
        Sparkles,
      );
    page(
      'Summarize page',
      'Summarize this page and highlight the most important details.',
      FileText,
    );
  }
  items.push({
    label: 'Check todos',
    text: 'Show my open todos for the current scope, starting with overdue and due today.',
    icon: ListChecks,
  });
  if (/^https?:\/\//i.test(url))
    page(
      'Translate page',
      'Translate the main content of this page into the language of our conversation.',
      Languages,
    );
  else
    items.push({
      label: 'Plan my day',
      text: 'Help me plan my day using my existing tasks and deadlines.',
      icon: Sparkles,
    });
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.label.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function usePageHookHints(scope: string, tabId?: string, url?: string) {
  const [result, setResult] = useState<{
    scope: string;
    hooks: AIHookHint[];
  }>();
  useEffect(() => {
    const bridge = window.electron?.siteDeveloper;
    if (!tabId || !url || !bridge?.pageHookHints) return;
    let version = 0;
    const read = () => {
      const request = ++version;
      void bridge
        .pageHookHints(tabId, url)
        .catch(() => [])
        .then((value) => {
          if (request === version) setResult({ scope, hooks: value });
        });
    };
    read();
    const off = bridge.onPagesChanged?.(read);
    let last: string | undefined;
    const stop = bridge.onEditing?.((states) => {
      const state = states.find((item) => item.tabId === tabId);
      const key = state ? state.sessionId + state.name : '';
      if (last !== key) {
        last = key;
        read();
      }
    });
    return () => {
      version++;
      off?.();
      stop?.();
    };
  }, [scope, tabId, url]);
  return result?.scope === scope ? result.hooks : [];
}

export function AIQuickPrompts({
  hooks = [],
  url,
  reply,
  onChoose,
}: {
  hooks?: AIHookHint[];
  url: string;
  reply: string;
  onChoose: (text: string, page: boolean, hook?: AIHookHint) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const activeHooks = useMemo(
    () => hooks.filter((h) => (hooks[0]?.editing ? h.editing : !h.inactive)),
    [hooks],
  );
  const items = useMemo(
    () => quickPrompts(reply, url, activeHooks),
    [reply, url, activeHooks],
  );
  useLayoutEffect(() => {
    const node = list.current!;
    if (node.contains(document.activeElement))
      node.querySelector('button')?.focus({ preventScroll: true });
    node.scrollLeft = 0;
  }, [reply]);
  useLayoutEffect(() => {
    const node = list.current!;
    const measure = () => {
      const left = node.scrollLeft > 1,
        right = node.scrollWidth - node.scrollLeft > node.clientWidth + 1;
      setEdges((prev) =>
        prev.left === left && prev.right === right ? prev : { left, right },
      );
    };
    measure();
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(measure);
    observer?.observe(node);
    node.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer?.disconnect();
      node.removeEventListener('scroll', measure);
    };
  }, [items]);
  // A newly visible chevron changes the viewport after keyboard navigation.
  useLayoutEffect(() => {
    const node = list.current!;
    const focused = document.activeElement;
    if (focused && node.contains(focused))
      focused.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [edges.left, edges.right]);
  const move = (direction: number) => {
    const el = list.current!;
    el.scrollBy({
      left: direction * el.clientWidth * 0.8,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
  };
  return (
    <div
      className="ai-quick-prompts"
      role="group"
      aria-label="Chat suggestions"
    >
      {edges.left && (
        <button
          type="button"
          className="ai-quick-prev"
          aria-label="Previous suggestions"
          onClick={() => move(-1)}
        >
          <ChevronLeft size={14} />
        </button>
      )}
      <div
        ref={list}
        className="ai-quick-scroll"
        data-prev={edges.left || undefined}
        data-next={edges.right || undefined}
        onFocus={(event) => {
          const button = event.target;
          button.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        }}
        onKeyDown={(event) => {
          if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key))
            return;
          const buttons = Array.from(
            event.currentTarget.querySelectorAll('button'),
          );
          const index = buttons.indexOf(event.target as HTMLButtonElement);
          const next =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? buttons.length - 1
                : index + (event.key === 'ArrowRight' ? 1 : -1);
          event.preventDefault();
          buttons[next]?.focus();
        }}
      >
        {items.map(({ label, text, icon: Icon, page }) => (
          <button
            type="button"
            key={label}
            className={Icon === Pencil ? 'ai-quick-edit' : undefined}
            title={label.startsWith('Manage ') ? label : text}
            onClick={() => {
              if (
                activeHooks.length === 1 &&
                (Icon === Pencil || Icon === SlidersHorizontal)
              )
                onChoose(text, true, activeHooks[0]);
              else onChoose(text, !!page);
            }}
          >
            <Icon size={13} aria-hidden="true" />
            <span dir="auto">{label}</span>
          </button>
        ))}
      </div>
      {edges.right && (
        <button
          type="button"
          className="ai-quick-next"
          aria-label="More suggestions"
          onClick={() => move(1)}
        >
          <ChevronRight size={14} />
        </button>
      )}
    </div>
  );
}
