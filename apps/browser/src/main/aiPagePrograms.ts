/* Fixed page programs for read_page, element lookup and page actions. */
/* Each program is serialized with .toString() and runs inside the page: keep bodies self-contained. */
import type { AIAccessMode } from '../browser/aiPermissions';
import { detectAIChallenges, listAIEmbeddedFrames } from '../browser/aiChallenges';

// Fixed page programs: model output is data, never executable JavaScript.
/**
 * read_page's in-page program: the page reader plus any human check waiting
 * (reported, never solved) and visible frames from other websites.
 */
export const readAIPageProgram = (args: string) =>
  `(() => { const page = (${readAIPage.toString()})(${args}); const verification = (${detectAIChallenges.toString()})(); const frames = (${listAIEmbeddedFrames.toString()})(); return {...page, ...(verification ? {verification} : {}), ...(frames.length ? {frames} : {})}; })()`;
export function readAIPage(
  maxText = 18000,
  wantedLabel = '',
  wantedRole = '',
  wantedNode?: Element,
  allowHiddenFileInput = false
) {
  const labelFor = (node: Element) => {
    const root = node.getRootNode() as Document | ShadowRoot;
    const labelledBy = (node.getAttribute('aria-labelledby') || '')
      .split(/\s+/)
      .filter(Boolean)
      .map((labelId) => root.getElementById?.(labelId)?.textContent || '')
      .join(' ')
      .trim();
    const labels = Array.from((node as HTMLInputElement).labels || [])
      .map((associatedLabel) => associatedLabel.textContent || '')
      .join(' ')
      .trim();
    const buttonValue =
      node instanceof HTMLInputElement &&
      ['button', 'submit', 'reset'].includes(node.type)
        ? node.value
        : '';
    let contextualLabel = '';
    const fieldControl = 'input,textarea,select,[role="combobox"],[role="checkbox"],[role="switch"],[aria-haspopup="listbox"]';
    if (node.matches(fieldControl) && !labelledBy && !node.getAttribute('aria-label') && !labels) {
      let parent = node.parentElement;
      for (let depth = 0; parent && depth < 2; depth += 1, parent = parent.parentElement) {
        if (parent.querySelector(fieldControl) !== node || parent.querySelectorAll(fieldControl).length !== 1) continue;
        const label = Array.from(parent.children).find(child => child !== node && !child.contains(node) && (child.matches('label,[data-label],legend,[class*="label"]') || !!child.querySelector('label,[data-label],legend')));
        if (label) contextualLabel = (label.textContent || '').trim();
        if (!contextualLabel && node.matches('input[type="checkbox"],input[type="radio"],[role="checkbox"],[role="switch"]'))
          contextualLabel = Array.from(parent.childNodes).filter(child => child !== node && !(child instanceof Element && (child.contains(node) || child.matches('script,style,svg,[aria-hidden="true"]')))).map(child => child.textContent || '').join(' ').trim();
        if (contextualLabel && contextualLabel.length <= 180) break;
        contextualLabel = '';
      }
    }
    return (
      labelledBy ||
      node.getAttribute('aria-label') ||
      labels ||
      contextualLabel ||
      buttonValue ||
      node.getAttribute('placeholder') ||
      node.textContent ||
      node.getAttribute('title') ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
  };

  const roleFor = (node: Element) => {
    const explicit = node.getAttribute('role')?.trim().split(/\s+/)[0];
    if (explicit) return explicit;
    if (node instanceof HTMLButtonElement) return 'button';
    if (node instanceof HTMLAnchorElement && node.hasAttribute('href'))
      return 'link';
    if (
      node instanceof HTMLTextAreaElement ||
      (node as HTMLElement).isContentEditable
    )
      return 'textbox';
    if (node instanceof HTMLSelectElement)
      return node.multiple || node.size > 1 ? 'listbox' : 'combobox';
    if (node instanceof HTMLInputElement) {
      if (['button', 'submit', 'reset'].includes(node.type)) return 'button';
      if (['checkbox', 'radio'].includes(node.type)) return node.type;
      if (node.type === 'range') return 'slider';
      if (node.type === 'number') return 'spinbutton';
      if (node.type === 'search') return 'searchbox';
      if (!['password', 'hidden', 'file'].includes(node.type)) return 'textbox';
    }
    return 'generic';
  };
  const valueFor = (node: Element) => {
    if (
      node instanceof HTMLInputElement &&
      ['password', 'hidden', 'file'].includes(node.type)
    )
      return undefined;
    if (
      node instanceof HTMLInputElement ||
      node instanceof HTMLTextAreaElement ||
      node instanceof HTMLSelectElement
    )
      return node.value;
    if (node.getAttribute('role') === 'combobox') return node.getAttribute('aria-valuetext') || (node.textContent || '').replace(/\s+/g,' ').trim();
    return undefined;
  };
  const signature = (node: Element) =>
    JSON.stringify([
      node.tagName,
      ...[
        'aria-label',
        'aria-labelledby',
        'contenteditable',
        'placeholder',
        'type',
        'href',
        'role',
        'disabled',
        'aria-disabled',
        'readonly',
        'aria-readonly',
        'accept',
        'multiple',
        'size',
      ].map((attribute) => node.getAttribute(attribute)),
      (node as HTMLElement).isContentEditable ? null : (node.textContent || '').slice(0, 180),
      (node as HTMLElement).isContentEditable ? null : labelFor(node),
      node.matches(':disabled'),
      node instanceof HTMLSelectElement
        ? [
            node.value,
            node.options.length,
            Array.from(
              { length: Math.min(200, node.options.length) },
              (_, index) => node.options[index]
            ).map((option) => [
              option.value,
              option.label,
              option.disabled,
              option.parentElement?.hasAttribute('disabled'),
              option.selected,
            ]),
          ]
        : undefined,
    ]);
  const nodes: Element[] = [];
  let visitedNodes = 0;
  const collect = (root: Document | ShadowRoot) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let node = walker.nextNode() as Element | null;
    while (node && nodes.length < 250 && visitedNodes < 50000) {
      visitedNodes += 1;
      const ancestor = node.parentElement?.closest('a,button,[role="button"],[role="option"],[role="menuitem"],[role="combobox"],[role="checkbox"]');
      if (
        (wantedNode || !ancestor || labelFor(ancestor) !== labelFor(node)) &&
        (!wantedLabel || wantedRole || !['listbox','menu','grid','region'].includes(roleFor(node)) || !Array.from(node.children).some(child=>labelFor(child)===wantedLabel)) &&
        (!['HTML', 'BODY'].includes(node.tagName)) &&
        !(node instanceof HTMLLabelElement && node.control) &&
        (node === wantedNode || node.matches(
          'a,button,input,textarea,select,canvas,[role="button"],[role="link"],[role="option"],[role="menuitem"],[role="combobox"],[role="checkbox"],[aria-haspopup],[onclick],[contenteditable],[draggable="true"],[role="slider"],[role="region"],[role="listbox"],[role="grid"],[tabindex]'
        ) || (getComputedStyle(node).cursor === 'pointer' && !!labelFor(node) && !Array.from(node.children).some(child => labelFor(child) === labelFor(node!))) || (!!wantedLabel && labelFor(node) === wantedLabel &&
          !['HTML', 'BODY'].includes(node.tagName) &&
          !Array.from(node.children).some(child => labelFor(child) === wantedLabel))) &&
        ((allowHiddenFileInput && node === wantedNode && node instanceof HTMLInputElement && node.type === 'file') ||
          (node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden')) &&
        (!wantedLabel || labelFor(node) === wantedLabel) &&
        (!wantedRole || roleFor(node) === wantedRole) &&
        (!wantedNode || node === wantedNode)
      )
        nodes.push(node);
      if (node.shadowRoot) collect(node.shadowRoot);
      node = walker.nextNode() as Element | null;
    }
  };
  collect(document);
  const snapshotId =
    window.crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  const bounds = nodes.map((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });
  (window as any).kudiumbrowserAISnapshot = {
    id: snapshotId,
    url: window.location.href,
    viewport: {width:window.innerWidth,height:window.innerHeight,scrollX:window.scrollX,scrollY:window.scrollY},
    createdAt: Date.now(),
    entries: nodes.map((node, index) => ({
      node,
      uploadOnly: allowHiddenFileInput && node === wantedNode && node instanceof HTMLInputElement && node.type === 'file',
      signature: signature(node),
      optionReceipts:
        node instanceof HTMLSelectElement
          ? new Map(
              Array.from(
                { length: Math.min(200, node.options.length) },
                (_, optionIndex) => {
                  const option = node.options[optionIndex];
                  return [
                    option,
                    JSON.stringify([
                      option.value,
                      option.label,
                      option.disabled,
                      option.parentElement?.hasAttribute('disabled'),
                      option.selected,
                    ]),
                  ];
                }
              )
            )
          : undefined,
      width: bounds[index].width,
      height: bounds[index].height,
    })),
  };
  const pageText = maxText === 0 ? '' : document.body?.innerText || '';
  return {
    snapshotId,
    url: window.location.href,
    title: document.title,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    text: pageText.slice(0, maxText),
    coverage: {
      visitedNodes,
      targetLimitReached: nodes.length === 250,
      traversalLimitReached: visitedNodes === 50000,
      textTruncated: pageText.length > maxText,
      textOmitted: maxText === 0,
      maxText,
    },
    elements: nodes.map((node, index) => ({
      id: index,
      tag: node.tagName,
      bounds: bounds[index],
      label: labelFor(node),
      role: roleFor(node),
      ...(node.hasAttribute('aria-expanded') ? {expanded:node.getAttribute('aria-expanded')==='true'} : {}),
      ...(node.hasAttribute('aria-selected') ? {selected:node.getAttribute('aria-selected')==='true'} : {}),
      value: valueFor(node)?.slice(0, 1000),
      valueTruncated: (valueFor(node)?.length || 0) > 1000,
      checked:
        node instanceof HTMLInputElement &&
        ['checkbox', 'radio'].includes(node.type)
          ? node.checked
          : node.getAttribute('aria-checked') || undefined,
      readOnly:
        node.hasAttribute('readonly') ||
        node.getAttribute('aria-readonly') === 'true',
      type: node.getAttribute('type'),
      href: node.getAttribute('href'),
      disabled:
        node.matches(':disabled') ||
        node.hasAttribute('disabled') ||
        node.getAttribute('aria-disabled') === 'true',
      multiple: node instanceof HTMLSelectElement ? node.multiple : undefined,
      selectedValues:
        node instanceof HTMLSelectElement
          ? Array.from(
              { length: Math.min(200, node.selectedOptions.length) },
              (_, selectedIndex) => node.selectedOptions[selectedIndex]
            ).map((option) => option.value)
          : undefined,
      optionsTruncated:
        node instanceof HTMLSelectElement && node.options.length > 200,
      options:
        node instanceof HTMLSelectElement
          ? Array.from(
              { length: Math.min(200, node.options.length) },
              (_, optionIndex) => node.options[optionIndex]
            ).map((option) => ({
              value: option.value,
              label: option.label,
              disabled:
                option.disabled ||
                !!option.parentElement?.hasAttribute('disabled'),
              selected: option.selected,
            }))
          : undefined,
    })),
  };
}
export function findAIElement(label: string) {
  const labelFor = (node: Element) => {
    const root = node.getRootNode() as Document | ShadowRoot;
    const labelledBy = (node.getAttribute('aria-labelledby') || '')
      .split(/\s+/)
      .filter(Boolean)
      .map((labelId) => root.getElementById?.(labelId)?.textContent || '')
      .join(' ')
      .trim();
    const labels = Array.from((node as HTMLInputElement).labels || [])
      .map((associatedLabel) => associatedLabel.textContent || '')
      .join(' ')
      .trim();
    const buttonValue =
      node instanceof HTMLInputElement &&
      ['button', 'submit', 'reset'].includes(node.type)
        ? node.value
        : '';
    let contextualLabel = '';
    const fieldControl = 'input,textarea,select,[role="combobox"],[role="checkbox"],[role="switch"],[aria-haspopup="listbox"]';
    if (node.matches(fieldControl) && !labelledBy && !node.getAttribute('aria-label') && !labels) {
      let parent = node.parentElement;
      for (let depth = 0; parent && depth < 2; depth += 1, parent = parent.parentElement) {
        if (parent.querySelector(fieldControl) !== node || parent.querySelectorAll(fieldControl).length !== 1) continue;
        const label = Array.from(parent.children).find(child => child !== node && !child.contains(node) && (child.matches('label,[data-label],legend,[class*="label"]') || !!child.querySelector('label,[data-label],legend')));
        if (label) contextualLabel = (label.textContent || '').trim();
        if (!contextualLabel && node.matches('input[type="checkbox"],input[type="radio"],[role="checkbox"],[role="switch"]'))
          contextualLabel = Array.from(parent.childNodes).filter(child => child !== node && !(child instanceof Element && (child.contains(node) || child.matches('script,style,svg,[aria-hidden="true"]')))).map(child => child.textContent || '').join(' ').trim();
        if (contextualLabel && contextualLabel.length <= 180) break;
        contextualLabel = '';
      }
    }
    return (
      labelledBy ||
      node.getAttribute('aria-label') ||
      labels ||
      contextualLabel ||
      buttonValue ||
      node.getAttribute('placeholder') ||
      node.textContent ||
      node.getAttribute('title') ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
  };

  let matches = 0;
  const visit = (root: Document | ShadowRoot) => {
    Array.from(root.querySelectorAll('*')).forEach((node) => {
      const ancestor = node.parentElement?.closest('a,button,[role="button"],[role="option"],[role="menuitem"],[role="combobox"],[role="checkbox"]');
      if (
        (!ancestor || labelFor(ancestor) !== labelFor(node)) &&
        (!node.matches('[role="listbox"],[role="menu"],[role="grid"],[role="region"]') || !Array.from(node.children).some(child=>labelFor(child)===label)) &&
        (node.matches(
          'a,button,input,textarea,select,canvas,[role="button"],[role="option"],[role="menuitem"],[role="combobox"],[contenteditable="true"],[draggable="true"],[role="slider"],[role="region"],[role="listbox"],[role="grid"],[tabindex]'
        ) || (!['HTML','BODY','LABEL'].includes(node.tagName) && labelFor(node) === label && !Array.from(node.children).some(child=>labelFor(child)===label))) &&
        node.getClientRects().length &&
        getComputedStyle(node).visibility !== 'hidden'
      ) {
        if (labelFor(node) === label) matches += 1;
      }
      if (node.shadowRoot) visit(node.shadowRoot);
    });
  };
  visit(document);
  if (matches > 1)
    throw new Error(
      'Element label is ambiguous. Read the page and use an element ID.'
    );
  return matches === 1;
}

/**
 * Resolve one selector to exactly one visible element, or throw. Uploads alone
 * may opt into hidden native file inputs. Forms:
 * css=<selector>, xpath=<expression>, href=<url or path>, text=<label>,
 * role=<role>[name=<label>]. Runs in the isolated world like read_page.
 */
export function resolveAISelector(
  selector: string,
  allowHiddenFileInput = false
): Element {
  const labelFor = (node: Element) => {
    const root = node.getRootNode() as Document | ShadowRoot;
    const labelledBy = (node.getAttribute('aria-labelledby') || '')
      .split(/\s+/)
      .filter(Boolean)
      .map((labelId) => root.getElementById?.(labelId)?.textContent || '')
      .join(' ')
      .trim();
    const labels = Array.from((node as HTMLInputElement).labels || [])
      .map((associatedLabel) => associatedLabel.textContent || '')
      .join(' ')
      .trim();
    const buttonValue =
      node instanceof HTMLInputElement &&
      ['button', 'submit', 'reset'].includes(node.type)
        ? node.value
        : '';
    let contextualLabel = '';
    const fieldControl = 'input,textarea,select,[role="combobox"],[role="checkbox"],[role="switch"],[aria-haspopup="listbox"]';
    if (node.matches(fieldControl) && !labelledBy && !node.getAttribute('aria-label') && !labels) {
      let parent = node.parentElement;
      for (let depth = 0; parent && depth < 2; depth += 1, parent = parent.parentElement) {
        if (parent.querySelector(fieldControl) !== node || parent.querySelectorAll(fieldControl).length !== 1) continue;
        const label = Array.from(parent.children).find(child => child !== node && !child.contains(node) && (child.matches('label,[data-label],legend,[class*="label"]') || !!child.querySelector('label,[data-label],legend')));
        if (label) contextualLabel = (label.textContent || '').trim();
        if (!contextualLabel && node.matches('input[type="checkbox"],input[type="radio"],[role="checkbox"],[role="switch"]'))
          contextualLabel = Array.from(parent.childNodes).filter(child => child !== node && !(child instanceof Element && (child.contains(node) || child.matches('script,style,svg,[aria-hidden="true"]')))).map(child => child.textContent || '').join(' ').trim();
        if (contextualLabel && contextualLabel.length <= 180) break;
        contextualLabel = '';
      }
    }
    return (
      labelledBy ||
      node.getAttribute('aria-label') ||
      labels ||
      contextualLabel ||
      buttonValue ||
      node.getAttribute('placeholder') ||
      node.textContent ||
      node.getAttribute('title') ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
  };
  const roleFor = (node: Element) => {
    const explicit = node.getAttribute('role')?.trim().split(/\s+/)[0];
    if (explicit) return explicit;
    if (node instanceof HTMLButtonElement) return 'button';
    if (node instanceof HTMLAnchorElement && node.hasAttribute('href'))
      return 'link';
    if (
      node instanceof HTMLTextAreaElement ||
      (node as HTMLElement).isContentEditable
    )
      return 'textbox';
    if (node instanceof HTMLSelectElement)
      return node.multiple || node.size > 1 ? 'listbox' : 'combobox';
    if (node instanceof HTMLInputElement) {
      if (['button', 'submit', 'reset'].includes(node.type)) return 'button';
      if (['checkbox', 'radio'].includes(node.type)) return node.type;
      if (node.type === 'range') return 'slider';
      if (node.type === 'number') return 'spinbutton';
      if (node.type === 'search') return 'searchbox';
      if (!['password', 'hidden', 'file'].includes(node.type)) return 'textbox';
    }
    return 'generic';
  };
  const visible = (node: Element) =>
    (allowHiddenFileInput && node instanceof HTMLInputElement && node.type === 'file') ||
    (node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden');
  const everywhere = (visit: (root: Document | ShadowRoot) => void) => {
    const walk = (root: Document | ShadowRoot) => {
      visit(root);
      root.querySelectorAll('*').forEach((node) => {
        if (node.shadowRoot) walk(node.shadowRoot);
      });
    };
    walk(document);
  };
  const match = /^(css|xpath|href|text|role)=([\s\S]+)$/.exec(selector.trim());
  if (!match)
    throw new Error(
      'Selector must be css=, xpath=, href=, text= or role=<role>[name=<label>].'
    );
  const [, kind, raw] = match;
  let candidates: Element[] = [];
  if (kind === 'css') {
    everywhere((root) => {
      candidates.push(...Array.from(root.querySelectorAll(raw)));
    });
  } else if (kind === 'xpath') {
    const result = document.evaluate(
      raw,
      document,
      null,
      XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
      null
    );
    for (let index = 0; index < result.snapshotLength; index += 1) {
      const node = result.snapshotItem(index);
      if (node instanceof Element) candidates.push(node);
    }
  } else if (kind === 'href') {
    const wanted = raw.trim();
    let absolute = '';
    try {
      absolute = new URL(wanted, window.location.href).href;
    } catch {
      absolute = '';
    }
    everywhere((root) => {
      root.querySelectorAll('a[href]').forEach((anchor) => {
        const link = anchor as HTMLAnchorElement;
        const path = `${link.pathname}${link.search}`;
        if (
          link.href === absolute ||
          link.getAttribute('href') === wanted ||
          path === wanted
        )
          candidates.push(link);
      });
    });
  } else {
    const wanted =
      kind === 'text'
        ? { label: raw.replace(/\s+/g, ' ').trim(), role: '' }
        : (() => {
            const parsed =
              /^([a-z]+)\[name=(?:"([^"]*)"|'([^']*)'|([^\]]*))\]$/.exec(
                raw.trim()
              );
            if (!parsed)
              throw new Error('Use role=<role>[name=<label>].');
            return {
              role: parsed[1],
              label: (parsed[2] ?? parsed[3] ?? parsed[4])
                .replace(/\s+/g, ' ')
                .trim(),
            };
          })();
    everywhere((root) => {
      root
        .querySelectorAll(kind === 'text' ? '*' :
          'a,button,input,textarea,select,canvas,[role],[contenteditable],[tabindex]'
        )
        .forEach((node) => {
          if (
            !['HTML','BODY'].includes(node.tagName) &&
            !(node instanceof HTMLLabelElement && node.control) &&
            (kind !== 'text' || !Array.from(node.children).some(child => labelFor(child) === wanted.label)) &&
            labelFor(node) === wanted.label &&
            (!wanted.role || roleFor(node) === wanted.role)
          )
            candidates.push(node);
        });
    });
  }
  candidates = candidates.filter(visible);
  if (candidates.length > 1)
    throw new Error(
      `Selector matched ${candidates.length} visible elements; make it unique.`
    );
  if (!candidates.length) throw new Error('No visible element matches that selector.');
  return candidates[0];
}

/** Wait for the DOM to go quiet after an action: 100 ms without mutations, capped at 1 s. */
export function settleAIPage() {
  return new Promise<number>((resolve) => {
    const start = performance.now();
    let last = start;
    const observer = new MutationObserver(() => {
      last = performance.now();
    });
    observer.observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    const tick = () => {
      const now = performance.now();
      if (now - last >= 100 || now - start >= 1000) {
        observer.disconnect();
        resolve(Math.round(now - start));
        return;
      }
      setTimeout(tick, 25);
    };
    // Timers rather than animation frames: a hidden window never paints.
    setTimeout(tick, 25);
  });
}

/** The supplied text is agent-owned; vault access stays in protected autofill. */
export function aiPageActionSource(mode: AIAccessMode, approved = false) {
  return `function(action,id,text,snapshotId,rebind){return (${actAIPage.toString()})(action,id,text,snapshotId,${approved || mode === 'standard' || mode === 'full'},rebind===true);}`;
}

/** Hit-test viewport coordinates, then route through the ordinary observed-target action. */
export function resolveAIPagePoint(x: number, y: number, snapshotId: string) {
  const snapshot = (window as any).kudiumbrowserAISnapshot;
  if (!snapshot || snapshot.id !== snapshotId || snapshot.url !== window.location.href || Date.now()-snapshot.createdAt>30000)
    throw new Error('Snapshot changed or expired. Read the page before a page-coordinate click.');
  if (snapshot.viewport.width !== window.innerWidth || snapshot.viewport.height !== window.innerHeight || snapshot.viewport.scrollX !== window.scrollX || snapshot.viewport.scrollY !== window.scrollY)
    throw new Error('Viewport changed. Read the page before a page-coordinate click.');
  if (!Number.isFinite(x) || !Number.isFinite(y) || x<0 || y<0 || x>=window.innerWidth || y>=window.innerHeight)
    throw new Error('Coordinate is outside the viewport.');
  let node = document.elementFromPoint(x,y);
  while(node?.shadowRoot) {
    const inner = node.shadowRoot.elementFromPoint(x,y);
    if (!inner || inner === node) break;
    node = inner;
  }
  if (!node || ['HTML','BODY','IFRAME'].includes(node.tagName)) throw new Error('No visible control at this coordinate. Use frameId for iframe contents.');
  const rect = node.getBoundingClientRect();
  return {node,x:x-rect.left,y:y-rect.top};
}

export function actAIPage(
  action: string,
  id: number,
  text: string,
  snapshotId?: string,
  allowPassword = false,
  rebind = false
) {
  const labelFor = (node: Element) => {
    const root = node.getRootNode() as Document | ShadowRoot;
    const labelledBy = (node.getAttribute('aria-labelledby') || '')
      .split(/\s+/)
      .filter(Boolean)
      .map((labelId) => root.getElementById?.(labelId)?.textContent || '')
      .join(' ')
      .trim();
    const labels = Array.from((node as HTMLInputElement).labels || [])
      .map((associatedLabel) => associatedLabel.textContent || '')
      .join(' ')
      .trim();
    const buttonValue =
      node instanceof HTMLInputElement &&
      ['button', 'submit', 'reset'].includes(node.type)
        ? node.value
        : '';
    let contextualLabel = '';
    const fieldControl = 'input,textarea,select,[role="combobox"],[role="checkbox"],[role="switch"],[aria-haspopup="listbox"]';
    if (node.matches(fieldControl) && !labelledBy && !node.getAttribute('aria-label') && !labels) {
      let parent = node.parentElement;
      for (let depth = 0; parent && depth < 2; depth += 1, parent = parent.parentElement) {
        if (parent.querySelector(fieldControl) !== node || parent.querySelectorAll(fieldControl).length !== 1) continue;
        const label = Array.from(parent.children).find(child => child !== node && !child.contains(node) && (child.matches('label,[data-label],legend,[class*="label"]') || !!child.querySelector('label,[data-label],legend')));
        if (label) contextualLabel = (label.textContent || '').trim();
        if (!contextualLabel && node.matches('input[type="checkbox"],input[type="radio"],[role="checkbox"],[role="switch"]'))
          contextualLabel = Array.from(parent.childNodes).filter(child => child !== node && !(child instanceof Element && (child.contains(node) || child.matches('script,style,svg,[aria-hidden="true"]')))).map(child => child.textContent || '').join(' ').trim();
        if (contextualLabel && contextualLabel.length <= 180) break;
        contextualLabel = '';
      }
    }
    return (
      labelledBy ||
      node.getAttribute('aria-label') ||
      labels ||
      contextualLabel ||
      buttonValue ||
      node.getAttribute('placeholder') ||
      node.textContent ||
      node.getAttribute('title') ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
  };
  const snapshot = (window as any).kudiumbrowserAISnapshot;
  if (
    !snapshot ||
    (snapshotId && snapshot.id !== snapshotId) ||
    snapshot.url !== window.location.href
  )
    throw new Error('Snapshot changed. Read the page again.');
  const signatureOf = (element: HTMLElement) =>
    JSON.stringify([
    element.tagName,
    ...[
      'aria-label',
      'aria-labelledby',
      'contenteditable',
      'placeholder',
      'type',
      'href',
      'role',
      'disabled',
      'aria-disabled',
      'readonly',
      'aria-readonly',
      'accept',
      'multiple',
      'size',
    ].map((attribute) => element.getAttribute(attribute)),
    element.isContentEditable ? null : (element.textContent || '').slice(0, 180),
    element.isContentEditable ? null : labelFor(element),
    element.matches(':disabled'),
    element instanceof HTMLSelectElement
      ? [
          element.value,
          element.options.length,
          Array.from(
            { length: Math.min(200, element.options.length) },
            (_, index) => element.options[index]
          ).map((option) => [
            option.value,
            option.label,
            option.disabled,
            option.parentElement?.hasAttribute('disabled'),
            option.selected,
          ]),
        ]
      : undefined,
    ]);
  const entry = snapshot.entries[id];
  let node = entry?.node as HTMLElement | undefined;
  const usable = (candidate: HTMLElement | undefined): candidate is HTMLElement =>
    !!candidate?.isConnected &&
    ((entry.uploadOnly === true && ['inspect', 'file_info'].includes(action) && candidate instanceof HTMLInputElement && candidate.type === 'file') ||
      (candidate.getClientRects().length > 0 && getComputedStyle(candidate).visibility !== 'hidden'));
  if (!usable(node) || (node && entry.signature !== signatureOf(node))) {
    // A re-rendered page often replaces nodes in place. For low-risk actions,
    // re-resolve the ref by its recorded fingerprint when exactly one visible
    // control still matches; anything ambiguous fails closed.
    if (!rebind) throw new Error('Target changed. Read the page again.');
    const matches: HTMLElement[] = [];
    const visit = (root: Document | ShadowRoot) => {
      root
        .querySelectorAll(
          'a,button,input,textarea,select,canvas,[role="button"],[contenteditable="true"],[draggable="true"],[role="slider"],[role="region"],[role="listbox"],[role="grid"],[tabindex]'
        )
        .forEach((candidate) => {
          const element = candidate as HTMLElement;
          if (usable(element) && signatureOf(element) === entry.signature)
            matches.push(element);
          if (candidate.shadowRoot) visit(candidate.shadowRoot);
        });
    };
    visit(document);
    if (matches.length !== 1)
      throw new Error('Target changed. Read the page again.');
    [node] = matches;
    entry.node = node;
  }
  const signature = signatureOf(node);
  if (entry.signature !== signature)
    throw new Error('Target changed. Read the page again.');
  if (
    node.matches(':disabled') ||
    node.hasAttribute('disabled') ||
    node.getAttribute('aria-disabled') === 'true'
  )
    throw new Error('Target is disabled.');
  if (action === 'read_options') {
    if (!(node instanceof HTMLSelectElement))
      throw new Error('Target is not a native select.');
    const { offset, limit } = JSON.parse(text);
    const options = Array.from(
      { length: Math.min(limit, Math.max(0, node.options.length - offset)) },
      (_, index) => {
        const option = node.options[offset + index];
        entry.optionReceipts.set(
          option,
          JSON.stringify([
            option.value,
            option.label,
            option.disabled,
            option.parentElement?.hasAttribute('disabled'),
            option.selected,
          ])
        );
        return {
          index: offset + index,
          value: option.value,
          label: option.label,
          disabled:
            option.disabled || !!option.parentElement?.hasAttribute('disabled'),
          selected: option.selected,
        };
      }
    );
    return {
      snapshotId: snapshot.id,
      elementId: id,
      multiple: node.multiple,
      offset,
      total: node.options.length,
      hasMore: offset + options.length < node.options.length,
      options,
    };
  }
  if (action === 'file_info') {
    if (!(node instanceof HTMLInputElement) || node.type !== 'file')
      throw new Error('Target is not a file input.');
    return {
      multiple: node.multiple,
      directory: node.webkitdirectory,
      accept: node.accept,
      files: Array.from(node.files || []).map((file) => ({
        name: file.name,
        size: file.size,
        ...(node.webkitdirectory
          ? { relativePath: file.webkitRelativePath }
          : {}),
      })),
    };
  }
  if (action === 'inspect') {
    const label = labelFor(node) || node.tagName;
    // Include form context so generic Submit/Continue buttons and Enter cannot
    // bypass review on a checkout or destructive confirmation form.
    const form = node.closest('form, [role="dialog"], [role="alertdialog"]');
    const context = `${label} ${node.getAttribute('href') || ''} ${
      form?.textContent?.slice(0, 4000) || ''
    } ${Array.from(form?.querySelectorAll('input') || [])
      .map((input) => `${input.name} ${input.autocomplete}`)
      .join(' ')}`;
    const control = node.closest('button, a, [role="button"], [role="menuitem"], input') || node;
    const actionLabel = labelFor(control);
    const transaction = /\b(?:pay|payment|purchase|buy|sell|transfer|checkout|donate|withdraw|withdrawal|swap|stake|unstake|subscribe|remit|refund|wire|transaction|send (?:funds|money|crypto)|sign (?:message|request)|approve (?:token|spending)|delete account|close account)\b|credit.?card|card.?number|cc-number|cc-csc|place.?order|confirm.?order/i;
    const financialAction = transaction.test(actionLabel) ||
      (transaction.test(context) && (control.matches('button, [role="button"], input[type="submit"], input[type="image"]') || !!form)) ||
      (/^(?:confirm|approve|sign|send|submit|continue)$/i.test(actionLabel) &&
        /wallet|crypto|checkout|payment|transaction|transfer|withdraw|banking|order summary|total due/i.test(
          document.title + ' ' + location.pathname + ' ' + (document.querySelector('h1')?.textContent || '')
        ));
    const sensitiveAction =
      /\b(?:delete|remove|erase|destroy|pay|payment|purchase|buy|transfer|checkout|donate|subscribe|unsubscribe|publish|send|authorize|grant)\b|credit.?card|card.?number|cc-number|cc-csc|place.?order|confirm.?order/i.test(
        context
      );
    const sensitiveInput =
      /secret|api.?key|token|credit.?card|card.?number|security.?code|\bcvv\b|\bpin\b|\botp\b|social.?security|cc-number|cc-csc/i.test(
        `${label} ${node.getAttribute('name') || ''} ${
          node.getAttribute('autocomplete') || ''
        }`
      );
    return {
      snapshotId: snapshot.id,
      label,
      passwordInput:
        node instanceof HTMLInputElement && node.type === 'password',
      downloadURL: node instanceof HTMLAnchorElement && /^https?:/.test(node.href) ? node.href : undefined,
      fileInput: node instanceof HTMLInputElement && node.type === 'file',
      hiddenFileInput: node instanceof HTMLInputElement && node.type === 'file' &&
        (!node.getClientRects().length || getComputedStyle(node).visibility === 'hidden'),
      sensitiveAction,
      financialAction,
      submitControl: control.matches('button[type="submit"], button:not([type]), input[type="submit"], input[type="image"]'),
      implicitSubmit: node.matches('input:not([type="checkbox"]):not([type="radio"])'),
      invalidForm: form instanceof HTMLFormElement && !form.noValidate &&
        !control.hasAttribute('formnovalidate') && form.matches(':invalid'),
      safeInteraction:
        !sensitiveAction &&
        ((node instanceof HTMLAnchorElement && /^https?:/.test(node.href)) ||
          node instanceof HTMLButtonElement ||
          node instanceof HTMLInputElement ||
          ['button', 'tab', 'menuitem', 'checkbox', 'radio'].includes(
            node.getAttribute('role') || ''
          ) ||
          /^(?:search|next(?: page)?|previous(?: page)?|back|expand|collapse|show(?: more)?|hide|menu|close menu|open menu|log.?in|sign.?in|continue|submit)$/i.test(
            label
          )),
      sensitiveInput,
      contentEditable: node.isContentEditable,
      htmlDraggable: Boolean(
        node.draggable || node.closest('[draggable="true"]')
      ),
    };
  }
  if (
    ![
      'point_no_scroll',
      'point_at_no_scroll',
      'select_preview',
      'key_validate',
    ].includes(action)
  )
    node.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  if (action === 'key_focus' || action === 'key_validate' || action === 'text_focus') {
    if (
      node instanceof HTMLInputElement &&
      (['file', 'hidden'].includes(node.type) ||
        (node.type === 'password' && !allowPassword))
    )
      throw new Error(
        'Password entry requires action approval. File and hidden targets use their dedicated tools.'
      );
    if (action === 'key_focus' || action === 'text_focus') node.focus();
    if (action === 'text_focus') {
      if (node.isContentEditable) {
        const selection = window.getSelection();
        if (!selection) throw new Error('Editor selection is unavailable.');
        const inside = !!selection.rangeCount && node.contains(selection.anchorNode) && node.contains(selection.focusNode);
        if (text === 'replace' || !inside) {
          const range = document.createRange(); range.selectNodeContents(node);
          if (text !== 'replace') range.collapse(true);
          selection.removeAllRanges(); selection.addRange(range);
        }
      } else if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
        if (text === 'replace') node.select();
      } else throw new Error('Focused target is not editable.');
    }
    if (
      node instanceof HTMLInputElement &&
      (['file', 'hidden'].includes(node.type) ||
        (node.type === 'password' && !allowPassword))
    )
      throw new Error('Target changed to a protected field.');
    const root = node.getRootNode() as Document | ShadowRoot;
    if (root.activeElement !== node)
      throw new Error('Target could not receive keyboard focus.');
    return 'Focused observed target.';
  }
  if (
    action === 'point' ||
    action === 'point_no_scroll' ||
    action === 'point_at' ||
    action === 'point_at_no_scroll' ||
    action === 'file_point'
  ) {
    if (
      action === 'file_point' &&
      (!(node instanceof HTMLInputElement) || node.type !== 'file')
    )
      throw new Error('Target is not a file input.');
    if (
      action !== 'file_point' &&
      node instanceof HTMLInputElement &&
      node.type === 'file'
    )
      throw new Error('Choose files yourself.');
    const rect = node.getBoundingClientRect();
    const left = Math.max(0, rect.left);
    const top = Math.max(0, rect.top);
    const right = Math.min(window.innerWidth, rect.right);
    const bottom = Math.min(window.innerHeight, rect.bottom);
    if (right <= left || bottom <= top)
      throw new Error('Target is outside the viewport.');
    let x = Math.floor((left + right) / 2);
    let y = Math.floor((top + bottom) / 2);
    if (action === 'point_at' || action === 'point_at_no_scroll') {
      if (
        Math.abs(rect.width - entry.width) > 0.5 ||
        Math.abs(rect.height - entry.height) > 0.5
      )
        throw new Error('Target resized. Read the page again.');
      const offset = JSON.parse(text);
      if (
        !Number.isFinite(offset.x) ||
        !Number.isFinite(offset.y) ||
        offset.x < 0 ||
        offset.y < 0 ||
        offset.x >= rect.width ||
        offset.y >= rect.height
      )
        throw new Error('Coordinates are outside the observed target.');
      x = rect.left + offset.x;
      y = rect.top + offset.y;
      if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight)
        throw new Error('Coordinate is outside the viewport.');
    }
    let hit = document.elementFromPoint(x, y);
    while (hit?.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === hit) break;
      hit = inner;
    }
    if (!hit || (hit !== node && !node.contains(hit)))
      throw new Error('Target is covered by another element.');
    return { x, y };
  }
  if (action === 'click') {
    node.click();
    return 'Clicked element.';
  }
  if (
    node instanceof HTMLInputElement &&
    (['file', 'hidden'].includes(node.type) ||
      (node.type === 'password' && !allowPassword))
  )
    throw new Error(
      'Password entry requires action approval. File and hidden targets use their dedicated tools.'
    );
  if (
    node.hasAttribute('readonly') ||
    node.getAttribute('aria-readonly') === 'true'
  )
    throw new Error('Target is read-only.');
  const prepareSelection = () => {
    if (!(node instanceof HTMLSelectElement))
      throw new Error('Target is not a native select.');
    const values = JSON.parse(text) as string[];
    if (!node.multiple && values.length > 1)
      throw new Error('This select allows only one option.');
    const options = Array.from(node.options);
    const selected = values.map((value) => {
      const matches = options.filter((option) => option.value === value);
      if (matches.length !== 1)
        throw new Error(
          'Option value is missing or ambiguous. Read the page again.'
        );
      const option = matches[0];
      const state = JSON.stringify([
        option.value,
        option.label,
        option.disabled,
        option.parentElement?.hasAttribute('disabled'),
        option.selected,
      ]);
      if (entry.optionReceipts?.get(option) !== state)
        throw new Error(
          'Option changed or was not observed. Use read_options before selecting.'
        );
      if (option.disabled || option.parentElement?.hasAttribute('disabled'))
        throw new Error(
          'Choose enabled option values from the observed options.'
        );
      return option;
    });
    return { values, options, selected };
  };
  if (action === 'select_preview')
    return prepareSelection().selected.map((option) => ({
      value: option.value,
      label: option.label,
    }));
  node.focus();
  if (action === 'select_options') {
    actAIPage('inspect', id, '', snapshotId);
    const { values, options, selected } = prepareSelection();
    const select = node as HTMLSelectElement;
    options.forEach((option) => {
      option.selected = selected.includes(option);
    });
    if (!values.length) select.selectedIndex = -1;
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
    const selectedValues = Array.from(select.selectedOptions).map(
      (option) => option.value
    );
    return {
      selectedValues,
      confirmed:
        node.isConnected &&
        selectedValues.length === values.length &&
        values.every((value) => selectedValues.includes(value)),
    };
  }
  if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
    const prototype =
      node instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(node, text);
  } else if (node instanceof HTMLSelectElement) {
    const option = Array.from(node.options).find((item) => item.value === text);
    if (
      !option ||
      option.disabled ||
      option.parentElement?.hasAttribute('disabled')
    )
      throw new Error('Choose an enabled option value from read_page.');
    node.value = text;
  } else if (node.isContentEditable) {
    actAIPage('text_focus', id, 'insert', snapshotId, allowPassword);
    if (!document.execCommand('insertText', false, text)) throw new Error('Editor rejected text insertion.');
  }
  else throw new Error('Target is not editable.');
  node.dispatchEvent(new Event('input', { bubbles: true }));
  node.dispatchEvent(new Event('change', { bubbles: true }));
  return 'Entered text.';
}
