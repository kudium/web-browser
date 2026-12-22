import {isDeviceLink} from '../../browser/devices';
/* Functional components use parameter defaults instead of deprecated defaultProps. */
/* eslint-disable react/require-default-props */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { AIGroup } from '../../browser/aiGroups';
import type { AIContextReference } from '../../browser/aiContext';
import { AIReferencePicker } from './AIReferencePicker';
import { browser } from '../../browser/client';
import { parseTabReference } from '../../browser/tabReferences';
import { parseAIFollowUp, type AIFollowUp } from '../../browser/aiFollowUps';
import { parseAISuggestions } from '../../browser/aiSuggestions';
import { splitAIRichResponse } from '../../browser/aiRichResponses';
import { RenderErrorBoundary } from './RenderErrorBoundary';
import { AIRichFallback } from './AIRichFallback';
import { Pencil, Reply, ThumbsUp, ThumbsDown, Heart } from 'lucide-react';
import type { AIReaction } from '../../browser/ai';
import { ChromeIconButton } from './ChromeIconButton';

const AIRichResponse = lazy(() => import('./AIRichResponse'));

/** Markdown remains presentation data: no raw HTML, active embeds or scripts. */
export function renderAIMessage(text: string, groups: AIGroup[] = []) {
  const renderer = new marked.Renderer();
  renderer.html = () => '';
  const escape = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  // Preserve image references as links without fetching model-provided embeds.
  renderer.image = ({ href, text: alt }) =>
    `<a href="${escape(href)}">${escape(alt || 'View image')}</a>`;
  const parsed = marked.parse(text, {
    renderer,
    gfm: true,
    breaks: false,
    async: false,
  });
  const clean = DOMPurify.sanitize(parsed, {
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|kudium):|#)/i,
    ALLOWED_TAGS: [
      'p',
      'br',
      'strong',
      'em',
      'del',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'ul',
      'ol',
      'li',
      'blockquote',
      'pre',
      'code',
      'hr',
      'a',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
      'input',
    ],
    ALLOWED_ATTR: [
      'href',
      'title',
      'class',
      'start',
      'align',
      'type',
      'checked',
      'disabled',
    ],
  });
  const document = new DOMParser().parseFromString(clean, 'text/html');
  document.querySelectorAll('a').forEach((link) => {
    try {
      const href = link.getAttribute('href') || '';
      if (isDeviceLink(href)) { link.classList.add('ai-device-link'); return; }
      const reference = parseTabReference(href);
      if (reference) {
        // Show the tab as a chip with its site icon, so the user can spot it.
        link.classList.add('ai-tab-deep-link');
        const tab = reference.tab ? groups.flatMap((group) => group.tabs).find((entry) => entry.id === reference.tab) : undefined;
        const icon = document.createElement(tab && /^(https?:|data:image\/)/i.test(tab.icon) ? 'img' : 'span');
        icon.className = 'ai-tab-deep-link-icon';
        icon.setAttribute('aria-hidden', 'true');
        if (icon instanceof HTMLImageElement) { icon.src = tab!.icon; icon.alt = ''; icon.referrerPolicy = 'no-referrer'; }
        link.prepend(icon);
        if (tab && !link.title) link.title = tab.name;
        return;
      }
      const followUp = parseAIFollowUp(href);
      if (followUp) {
        // One click adds the follow-up; the person's click is the consent.
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ai-follow-up';
        button.dataset.followUp = JSON.stringify(followUp);
        const label = followUp.date ? new Date(`${followUp.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
        button.title = `Add “${followUp.title}” to your todos${label ? ` for ${label}` : ''}`;
        const icon = document.createElement('span');
        icon.className = 'ai-follow-up-icon';
        icon.setAttribute('aria-hidden', 'true');
        const text = document.createElement('span');
        text.textContent = link.textContent?.trim() || 'Add to todo';
        // The spoken name starts with the visible text, then names the todo.
        button.setAttribute('aria-label', `${text.textContent}: ${followUp.title}${label ? `, ${label}` : ''}`);
        button.append(icon, text);
        if (label) {
          const when = document.createElement('span');
          when.className = 'ai-follow-up-date';
          when.textContent = label;
          button.append(when);
        }
        link.replaceWith(button);
        return;
      }
      if (/^#kudiumbrowser-(?:note|activity)-[a-zA-Z0-9_-]{1,100}$/.test(href))
        return;
      const url = new URL(href);
      if (!['http:', 'https:', 'mailto:'].includes(url.protocol))
        throw new Error('Unsupported link');
      link.href = url.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    } catch {
      link.removeAttribute('href');
    }
  });
  // Convert only plain text mentions; code, links and HTML never act as references.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  nodes.forEach((node) => {
    if (node.parentElement?.closest('a,pre,code')) return;
    const value = node.textContent || '';
    const pattern = /(?:^|\s)@([a-z0-9-]+)(?:\/([a-z0-9-]+))?(?=$|[\s.,!?;:])/g;
    const fragment = document.createDocumentFragment();
    let offset = 0;
    [...value.matchAll(pattern)].forEach((match) => {
      const group = groups.find((entry) => entry.slug === match[1]);
      const page =
        match[2] && group?.tabs.find((entry) => entry.slug === match[2]);
      if (!group || (match[2] && !page)) return;
      const start = match.index! + (match[0].startsWith('@') ? 0 : 1);
      fragment.append(document.createTextNode(value.slice(offset, start)));
      const link = document.createElement('a');
      link.href = `#kudiumbrowser-reference-${encodeURIComponent(group.id)}${
        page ? `/${encodeURIComponent(page.id)}` : ''
      }`;
      link.className = 'ai-inline-reference';
      const name = page ? page.name : group.name;
      link.textContent = `@${
        name.length > 36 ? `${name.slice(0, 33)}…` : name
      }`;
      link.title = `${group.name} · ${group.tabs.length} tabs`;
      fragment.append(link);
      offset = match.index! + match[0].length;
    });
    if (offset) {
      fragment.append(document.createTextNode(value.slice(offset)));
      node.replaceWith(fragment);
    }
  });
  document.querySelectorAll('input').forEach((input) => {
    input.type = 'checkbox';
    input.disabled = true;
  });
  return document.body.innerHTML;
}

export function AIMessage({
  text,
  groups = [],
  onReference,
  onTabContextMenu,
  onGroupContextMenu,
  inlineSuggestions = true,
  followUps = false,
  onSuggestion,
  onReuse,
  reuseLabel = 'Edit',
  onOpenLink,
  rich = false,
  streaming = false,
  reaction,
  onReaction,
  reactionDecision = false,
}: {
  text: string;
  groups?: AIGroup[];
  onReference?: (reference: AIContextReference) => void;
  onTabContextMenu?: (id: string) => void;
  onGroupContextMenu?: (id: string) => void;
  inlineSuggestions?: boolean;
  followUps?: boolean;
  onSuggestion?: (prompt: string, previous?: string) => void;
  onReuse?: (text: string) => void;
  reuseLabel?: 'Edit' | 'Reply to';
  onOpenLink?: (url: string) => boolean;
  rich?: boolean;
  streaming?: boolean;
  reaction?: AIReaction;
  onReaction?: (reaction: AIReaction | null) => Promise<void>;
  reactionDecision?: boolean;
}) {
  const reply = useMemo(
    () => (followUps ? parseAISuggestions(text) : { text, suggestions: [] }),
    [text, followUps]
  );
  const parts = useMemo(() => {
    const sections = rich ? splitAIRichResponse(reply.text, streaming) : [{ type: 'markdown' as const, text: reply.text }];
    return sections.map(part => part.type === 'markdown'
      ? { ...part, html: renderAIMessage(part.text, groups) }
      : part);
  }, [reply.text, groups, rich, streaming]);
  const [selected, setSelected] = useState<AIGroup>();
  const [copyError, setCopyError] = useState('');
  const [linkError, setLinkError] = useState('');
  const [reacting, setReacting] = useState(false);
  const [reactionError, setReactionError] = useState('');
  const reactionText = useRef(text);
  reactionText.current = text;
  useEffect(() => { setReacting(false); setReactionError(''); }, [text]);
  const react = async (choice: AIReaction) => {
    if (!onReaction || reacting) return;
    setReacting(true); setReactionError('');
    try { await onReaction(choice === reaction && !reactionError ? null : choice); }
    catch { if (reactionText.current === text) setReactionError('Could not send your feedback. Try again.'); }
    finally { if (reactionText.current === text) setReacting(false); }
  };
  const openLink = useRef(onOpenLink);
  openLink.current = onOpenLink;
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const click = (event: MouseEvent) => {
      const followUp = (event.target as HTMLElement).closest<HTMLButtonElement>('button.ai-follow-up');
      if (followUp) {
        event.preventDefault();
        if (followUp.disabled) return;
        let value: AIFollowUp;
        try { value = JSON.parse(followUp.dataset.followUp || ''); } catch { return; }
        followUp.disabled = true;
        followUp.setAttribute('aria-busy', 'true');
        const settle = (added: boolean) => {
          followUp.removeAttribute('aria-busy');
          const text = followUp.querySelector('span:not(.ai-follow-up-icon):not(.ai-follow-up-date)');
          if (added) {
            followUp.classList.add('ai-follow-up-added');
            if (text) text.textContent = 'Added to todos';
            followUp.setAttribute('aria-label', `Added to todos: ${value.title}`);
          } else followUp.disabled = false;
        };
        window.dispatchEvent(new CustomEvent('kudiumbrowser-add-follow-up', { detail: { followUp: value, settle } }));
        return;
      }
      const deviceLink = (event.target as HTMLElement).closest<HTMLAnchorElement>('a.ai-device-link');
      if (deviceLink && isDeviceLink(deviceLink.getAttribute('href') || '')) {
        event.preventDefault();
        window.dispatchEvent(new Event('kudium-open-devices'));
        return;
      }
      const deepLink = (event.target as HTMLElement).closest<HTMLAnchorElement>('a.ai-tab-deep-link');
      if (deepLink && parseTabReference(deepLink.getAttribute('href') || '')) {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent('kudiumbrowser-open-tab-reference', { detail: deepLink.getAttribute('href') }));
        return;
      }
      const activity = (event.target as HTMLElement).closest(
        'a[href^="#kudiumbrowser-activity-"]'
      );
      if (activity) {
        event.preventDefault();
        window.dispatchEvent(
          new CustomEvent('kudiumbrowser-open-activity', {
            detail: activity
              .getAttribute('href')!
              .slice('#kudiumbrowser-activity-'.length),
          })
        );
        return;
      }
      const noteLink = (event.target as HTMLElement).closest(
        'a[href^="#kudiumbrowser-note-"]'
      );
      if (noteLink) {
        event.preventDefault();
        window.dispatchEvent(
          new CustomEvent('kudiumbrowser-open-note', {
            detail: noteLink
              .getAttribute('href')!
              .slice('#kudiumbrowser-note-'.length),
          })
        );
        return;
      }
      const link = (event.target as HTMLElement).closest(
        'a.ai-inline-reference'
      );
      if (!link) {
        const webLink = (event.target as HTMLElement).closest<HTMLAnchorElement>(
          'a[href]'
        );
        if (!webLink || !/^https?:/i.test(webLink.href)) return;
        event.preventDefault();
        setLinkError('');
        try {
          if (!openLink.current?.(webLink.href))
            setLinkError(
              'Could not open this link. Select an available, unlocked group and try again.'
            );
        } catch {
          setLinkError('Could not open this link. Try again.');
        }
        return;
      }
      event.preventDefault();
      const [groupId, tabId] = (link.getAttribute('href') || '')
        .slice('#kudiumbrowser-reference-'.length)
        .split('/')
        .map(decodeURIComponent);
      const group = groups.find((entry) => entry.id === groupId);
      if (!group) return;
      if (tabId)
        window.dispatchEvent(
          new CustomEvent('kudiumbrowser-ai-focus-tab', { detail: tabId })
        );
      setSelected(group);
    };
    const node = element.current;
    node?.addEventListener('click', click);
    const middleClick = (event: MouseEvent) => {
      if (event.button === 1) click(event);
    };
    node?.addEventListener('auxclick', middleClick);
    return () => {
      node?.removeEventListener('click', click);
      node?.removeEventListener('auxclick', middleClick);
    };
  }, [groups]);
  return (
    <>
      <div
        className="ai-message-content"
        ref={element}
        onContextMenu={(event) => {
          const target = event.target as HTMLElement;
          const link = target.closest<HTMLAnchorElement>('a');
          if (link?.classList.contains('ai-inline-reference')) {
            const [groupId, tabId] = (link.getAttribute('href') || '')
              .slice('#kudiumbrowser-reference-'.length)
              .split('/')
              .map(decodeURIComponent);
            const group = groups.find((entry) => entry.id === groupId);
            if (group && (tabId ? onTabContextMenu : onGroupContextMenu)) {
              event.preventDefault();
              event.stopPropagation();
              if (tabId && group.tabs.some((tab) => tab.id === tabId))
                onTabContextMenu?.(tabId);
              else if (!tabId) onGroupContextMenu?.(groupId);
              return;
            }
          }
          event.preventDefault();
          event.stopPropagation();
          const selection = window.getSelection();
          const selectedText =
            selection?.anchorNode &&
            element.current?.contains(selection.anchorNode)
              ? selection.toString()
              : '';
          const code = target.closest('pre,code')?.textContent || '';
          const href = link?.href || '';
          const safeLink = /^(https?:|mailto:)/i.test(href);
          browser
            .nativeMenu([
              ...(safeLink
                ? [
                    {
                      id: 'open',
                      label: /^https?:/i.test(href)
                        ? 'Open link in new tab'
                        : 'Open link',
                    },
                    { id: 'link', label: 'Copy link' },
                    { type: 'separator' as const },
                  ]
                : []),
              ...(selectedText
                ? [{ id: 'selection', label: 'Copy selection' }]
                : []),
              ...(code ? [{ id: 'code', label: 'Copy code' }] : []),
              { id: 'message', label: 'Copy message' },
              ...(onReuse
                ? [
                    { type: 'separator' as const },
                    { id: 'reuse', label: reuseLabel },
                  ]
                : []),
            ])
            .then(async (choice) => {
              if (choice === 'reuse') onReuse?.(text);
              else if (
                choice === 'open' && safeLink && link?.isConnected &&
                element.current?.contains(link)
              ) link.click();
              else if (choice === 'link' && safeLink)
                await navigator.clipboard.writeText(href);
              else if (choice === 'selection')
                await navigator.clipboard.writeText(selectedText);
              else if (choice === 'code')
                await navigator.clipboard.writeText(code);
              else if (choice === 'message')
                await navigator.clipboard.writeText(reply.text);
              return undefined;
            })
            .catch(() => setCopyError('Could not copy. Try again.'));
        }}
      >
        {parts.map((part, index) => part.type === 'markdown'
          // HTML is parsed Markdown, sanitized with DOMPurify and restricted above.
          // eslint-disable-next-line react/no-danger
          ? <div key={index} className="ai-markdown" dangerouslySetInnerHTML={{ __html: part.html }} />
          : <RenderErrorBoundary key={index} label="Rich response" recovery={<AIRichFallback source={part.source} />}>
              <Suspense fallback={<span className="ai-rich-loading" role="status">Preparing response…</span>}>
                <AIRichResponse source={part.source} streaming={streaming} onAnswer={onSuggestion} />
              </Suspense>
            </RenderErrorBoundary>)}
      </div>
      {inlineSuggestions && onSuggestion && !!reply.suggestions.length && !parts.some(part => part.type === 'openui' && /\bChoices\s*\(/.test(part.source)) && (
        <div
          className="ai-follow-up-suggestions"
          aria-label="Suggested follow-ups"
        >
          <span>What’s next</span>
          {reply.suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => onSuggestion(suggestion)}
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}
      {(onReuse || onReaction) && text.trim() && !streaming && (
        <div className={`ai-message-actions${reuseLabel === 'Reply to' ? ' ai-message-actions-reply' : ''}`} data-reaction={reaction || undefined} data-decision={reactionDecision && !!onReaction || undefined} aria-label="Response actions">
          {onReuse && <ChromeIconButton icon={reuseLabel === 'Reply to' ? Reply : Pencil}
            className="workspace-row-action ai-message-action" label={reuseLabel}
            onClick={() => onReuse(text)} />}
          {onReaction && ([
            { value: 'helpful' as const, label: reactionDecision ? 'Go ahead' : 'Helpful', icon: ThumbsUp },
            { value: 'unhelpful' as const, label: reactionDecision ? 'Revise' : 'Missed the mark', icon: ThumbsDown },
            { value: 'love' as const, label: 'Loved it', icon: Heart },
          ]).filter(choice => !reactionDecision || choice.value !== 'love').map(choice => <ChromeIconButton key={choice.value} icon={choice.icon}
            className={`workspace-row-action ai-message-action ai-message-reaction${reactionDecision ? ' ai-message-decision' : ''}`} label={choice.label} text={reactionDecision ? choice.label : undefined}
            aria-pressed={reaction === choice.value} disabled={reacting} onClick={() => void react(choice.value)} />)}
        </div>
      )}
      {reactionError && <p className="ai-message-reaction-error" role="alert">{reactionError}</p>}
      {copyError && <p role="alert">{copyError}</p>}
      {linkError && <p role="alert">{linkError}</p>}
      {selected && (
        <AIReferencePicker
          key={selected.id}
          group={selected}
          onTabContextMenu={onTabContextMenu}
          onGroupContextMenu={onGroupContextMenu}
          initialOpen
          onClose={() => setSelected(undefined)}
          onAdd={(ref) => onReference?.(ref)}
        />
      )}
    </>
  );
}
