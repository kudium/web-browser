import { LayoutGrid, ListTree } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { browser } from '../../browser/client';
import {
  appearanceBackground,
  decorationFits,
  spaceDecorationContentSelector,
  fullSpaceDecorationSelector,
  type DecorationBounds,
  emptyHookVisualState,
  type HookDecoration,
  type HookVisualState,
  type HookAppearance,
} from '../../browser/hookVisuals';
import {
  installSpaceSurfaceAttention,
  spaceSurfaceBounds,
} from '../../utils/spaceDecorationSurface';
import { GluttonDecoration } from './GluttonDecoration';
import { ChromeIconButton } from './ChromeIconButton';
import {
  installDecorationOverlay,
  type DecorationOverlayUpdate,
} from '../../utils/decorationOverlay';
import { maxPanelTint } from '../../browser/ambient';
import { matchedPanel } from '../../browser/workspaceAppearance';
import type { AppTheme } from '../../utils/appTheme';

const panelTint = 'linear-gradient(var(--panel-tint,transparent),var(--panel-tint,transparent))';

// Bound every stop, including the 20% ambient highlight. A single midpoint
// can select dark type over the dark end of a gradient. Keep the theme's ink
// and use only as much neutral tint as the most demanding stop requires.
function panelLayers(image: string | number | undefined, matching: boolean, paint?: HookAppearance['background']) {
  const colors = paint?.gradient?.colors || (paint?.color ? [paint.color] : []);
  const channels = !paint?.image && colors.length && colors.every(color => color.length === 7)
    ? colors.flatMap(color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)))
    : [0, 255]; // Images, translucent stops and glass can have any backdrop.
  const ambient = matching ? maxPanelTint : 0;
  const low = Math.min(...channels) * (1 - ambient);
  const high = Math.max(...channels) * (1 - ambient) + 255 * ambient;
  // Composite toward white or black to keep channels above 170 or below 84.
  const light = low < 170 ? (170 - low) / (255 - low) : 0;
  const dark = high > 84 ? (high - 84) / high : 0;
  const shade = `light-dark(rgb(255 255 255 / ${light.toFixed(3)}),rgb(0 0 0 / ${dark.toFixed(3)}))`;
  return [`linear-gradient(${shade},${shade})`, matching && panelTint, image !== 'none' && image].filter(Boolean).join(',');
}

const panelInk = 'color:var(--gray-12);--gray-11:color-mix(in srgb,var(--gray-12) 92%,transparent);--gray-10:var(--gray-11);';

// Native vibrancy supplies the blur. Tint the backing layer only, so text,
// controls and ambient updates stay sharp and require no second blur pass.
function glassRule(value: HookAppearance, selector: string, matching: boolean) {
  const paint = value.background;
  if (!paint || paint.image || (!paint.color && !paint.gradient)) return '';
  const frame = value.target === 'frame';
  const scope = frame
    ? ":where([data-platform='darwin']) .workspace:where([data-glass='true'])"
    : `:where([data-platform='darwin'] .workspace[data-glass='true'][data-ai-glass='true']) ${selector}`;
  const tint = (color: string) => frame
    ? `color-mix(in srgb,${color} 42%,transparent)`
    : `color-mix(in srgb,color-mix(in srgb,${color} 62%,var(--color-background)) 46%,transparent)`;
  // Matched panels already sit over the painted frame. Show that same
  // continuous gradient through the glass instead of painting it twice.
  const fill = matching ? 'color-mix(in srgb,var(--color-background) 10%,transparent)'
    : paint.color ? tint(paint.color) : 'transparent';
  const gradient = paint.gradient;
  const image = matching ? 'none' : gradient
    ? `linear-gradient(${gradient.angle}deg,${gradient.colors.map(tint).join(',')})`
    : 'none';
  return `@media (prefers-reduced-transparency:no-preference) and (prefers-contrast:no-preference) {
    ${scope}{background-color:${fill} !important;background-image:${frame ? image : matching ? panelTint : panelLayers(image, false)} !important;}
  }`;
}

export function appearanceStyleRule(value: HookAppearance, theme: AppTheme, matching = false) {
  const selector =
    value.target === 'frame'
      ? '.workspace'
      : value.target === 'panels'
        ? '[data-hook-panel-surface]'
        : `[data-hook-panel-surface="${value.target.panel}"]`;
  const background = appearanceBackground(value.background, theme.frame);
  const saved = matching || theme.appearance?.appearances.includes(value);
  const paintedPanel = saved && value.target !== 'frame' && !!background.backgroundImage;
  if (paintedPanel) background.backgroundImage = panelLayers(background.backgroundImage, matching, value.background);
  const properties = {
    ...background,
    ...(value.borderColor ? { borderColor: value.borderColor } : {}),
    ...(value.borderRadius !== undefined && value.target !== 'frame'
      ? { borderRadius: `${value.borderRadius}px` }
      : {}),
  };
  const inner =
    value.target !== 'frame' &&
    value.background &&
    Object.keys(value.background).length
      ? `${selector} .assistant-panel-content{background:transparent !important;}`
      : '';
  const contrast = paintedPanel ? panelInk : '';
  const glass = saved ? glassRule(value, selector, matching) : '';
  return `${selector}{${contrast}${Object.entries(properties)
    .map(
      ([key, v]) =>
        `${key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}:${v} !important;`,
    )
    .join('')}}${inner}${glass}`;
}
function Decoration({
  value,
  nativeKey,
  paused,
}: {
  value: HookDecoration;
  nativeKey?: string;
  paused: boolean;
}) {
  const animal = useRef<HTMLDivElement>(null),
    cover = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<HTMLElement | null>(null);
  const [overlayState, setOverlayState] = useState<DecorationOverlayUpdate>({
    attention: true,
    progress: 0,
    step: 0,
    concealing: false,
  });
  const overlay =
    value.overlay ||
    (value.effect
      ? { idleMs: value.effect.idleMs ?? 4000, stepMs: 2400 }
      : undefined);
  const overlayEvents = value.events?.includes('overlay-changed');
  useEffect(() => {
    setArea(animal.current?.closest<HTMLElement>('.workspace-sidebar') || null);
  }, []);
  useEffect(() => {
    if (!area || !animal.current || !cover.current || !overlay || paused)
      return undefined;
    return installDecorationOverlay(
      animal.current,
      cover.current,
      { ...overlay, contentOverlap: value.layer === 'foreground' },
      (update) => {
        setOverlayState(update);
        if (nativeKey && overlayEvents)
          void browser
            .visualRequest({
              action: 'event',
              key: nativeKey,
              type: 'overlay-changed',
              value: update,
            })
            .catch(() => {});
      },
    );
  }, [
    area,
    paused,
    overlay?.idleMs,
    overlay?.stepMs,
    nativeKey,
    overlayEvents,
    value.layer,
  ]);
  useEffect(() => {
    if (!area || !value.surface || !nativeKey || paused) return;
    return installSpaceSurfaceAttention(area, value.surface, (attention) => {
      void browser
        .visualRequest({
          action: 'event',
          key: nativeKey,
          type: 'surface-attention',
          value: attention,
        })
        .catch(() => {});
    });
  }, [
    area,
    value.surface?.type,
    value.surface?.interactive,
    value.surface?.restoreOnHover,
    value.surface?.idleMs,
    nativeKey,
    paused,
  ]);
  const p = value.position,
    anchor = p?.anchor || 'bottom-right';
  const style: CSSProperties = {
    width: value.size?.width || (value.effect ? 128 : 64),
    height: value.size?.height || (value.effect ? 128 : 64),
    [anchor.includes('left') ? 'left' : 'right']: p?.offsetX || 0,
    [anchor.includes('top') ? 'top' : 'bottom']: p?.offsetY || 0,
    animationName:
      !nativeKey && value.animation
        ? 'hook-decoration-' + value.animation.preset
        : undefined,
    animationDuration: `${value.animation?.durationMs || 1800}ms`,
    animationIterationCount: value.animation?.repeat === false ? 1 : 'infinite',
    animationPlayState: paused ? 'paused' : 'running',
  };
  return (
    <>
      {area &&
        overlay &&
        createPortal(
          <div
            className="decoration-cover"
            ref={cover}
            hidden={paused}
            aria-hidden="true"
          />,
          area,
        )}
      <div
        ref={animal}
        className="hook-decoration"
        style={style}
        aria-hidden="true"
        data-hook-decoration-key={nativeKey}
        data-decoration-layer={value.layer}
        data-decoration-surface={value.surface?.type}
      >
        {value.effect ? (
          <GluttonDecoration update={overlayState} paused={paused} />
        ) : (
          !nativeKey && <img src={value.asset} alt="" draggable={false} />
        )}
      </div>
    </>
  );
}
/** One subscription per workspace; floating panels inherit the existing style copier. */
export function HookVisuals({
  groupId,
  paused,
  theme,
}: {
  groupId?: string;
  paused: boolean;
  theme: AppTheme;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [controlsHost, setControlsHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setControlsHost(
      stage.current?.closest('.workspace-sidebar')?.querySelector<HTMLElement>(
        '[data-space-widget-controls]',
      ) || null,
    );
  }, []);
  const [rawState, setState] = useState<HookVisualState>(emptyHookVisualState);
  const locked = !!(theme.appearance?.appearances.length || theme.appearance?.hooks.some(hook => hook.enabled) || rawState.appearances.some(entry => entry.scope === 'workspace') || rawState.decorations.some(entry => entry.scope === 'workspace')) && !theme.appearance?.allowPageOverrides;
  const visible = (entry: {scope?: string; groupId: string}) => entry.scope === 'workspace' || (!locked && entry.groupId === groupId);
  const state = {...rawState, appearances: rawState.appearances.filter(visible), decorations: rawState.decorations.filter(visible)};
  const suspended = paused || state.active === false;
  const [reduced, setReduced] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => {
    let active = true,
      changed = false;
    const stop = browser.onHookVisuals((value) => {
      changed = true;
      if (active) setState(value);
    });
    void browser
      .hookVisuals()
      .then((value) => {
        if (active && !changed) setState(value);
      })
      .catch(() => {});
    const media = matchMedia('(prefers-reduced-motion: reduce)'),
      motion = () => setReduced(media.matches),
      visibility = () => setHidden(document.hidden);
    media.addEventListener('change', motion);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      active = false;
      stop();
      media.removeEventListener('change', motion);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  // Appearance-only updates must not blank or refocus retained native widgets.
  const nativeLayoutKey = JSON.stringify(
    state.decorations
      .filter((e) => (e.scope === 'workspace' || e.groupId === groupId) && e.url)
      .map((e) => ({
        key: e.key,
        url: e.url,
        layer: e.value.layer,
        size: e.value.size,
        position: e.value.position,
        surface: e.value.surface,
        events: e.value.events,
      })),
  );
  useEffect(() => {
    if (
      !state.decorations.some((entry) => (entry.scope === 'workspace' || entry.groupId === groupId) && entry.url)
    )
      return undefined;
    const root = stage.current,
      area = root?.closest('.workspace-sidebar');
    if (!root || !area) return undefined;
    let frame: number | undefined;
    const tracked = new Set<Element>();
    const publishedBounds = new Map<string, DecorationBounds>();
    const publish = () => {
      frame = undefined;
      const entries: Array<{ key: string; bounds: unknown }> = [];
      const controls = [
        ...area.querySelectorAll(
          'button,a,input,textarea,select,[role="button"],[role="tab"]',
        ),
      ];
      for (const control of tracked)
        if (!controls.includes(control)) {
          resize.unobserve(control);
          tracked.delete(control);
        }
      if (controls.length <= 256)
        for (const control of controls)
          if (!tracked.has(control)) {
            tracked.add(control);
            resize.observe(control);
          }
      const safe = !suspended && !hidden && !reduced && controls.length <= 256;
      const boxes = safe
        ? controls.map((control) => ({
            bounds: control.getBoundingClientRect(),
            content: !!control.closest(spaceDecorationContentSelector),
            fullContent: !!control.closest(fullSpaceDecorationSelector),
          }))
        : [];
      const stageBounds = root.getBoundingClientRect();
      // Popup geometry is a keep-out, rather than a reason to suspend every scene.
      const popups = [
        ...document.querySelectorAll<HTMLElement>(
          '[data-radix-popper-content-wrapper],.rt-BaseDialogOverlay[data-state="open"],[data-native-overlay-content]',
        ),
      ].slice(0, 64);
      const keepouts = [
        ...boxes,
        ...popups.map((p) => ({
          bounds: p.getBoundingClientRect(),
          content: false,
        })),
      ];
      const regions = [
        ...area.querySelectorAll<HTMLElement>(spaceDecorationContentSelector),
      ]
        .filter((n) => !n.closest('.sidebar-outgoing'))
        .slice(0, 32)
        .map((n) => n.getBoundingClientRect());
      const fullRegions = [
        ...area.querySelectorAll<HTMLElement>(fullSpaceDecorationSelector),
      ]
        .slice(0, 4)
        .map((n) => n.getBoundingClientRect());
      for (const node of root.querySelectorAll<HTMLElement>(
        '[data-hook-decoration-key]',
      )) {
        const full = node.dataset.decorationSurface === 'space';
        const surfaceStage = full ? area.getBoundingClientRect() : stageBounds;
        const surfaceKeepouts = full
          ? [
              ...boxes.map((b) => ({ ...b, content: b.fullContent })),
              ...popups.map((p) => ({
                bounds: p.getBoundingClientRect(),
                content: false,
              })),
            ]
          : keepouts;
        const b = node.dataset.decorationSurface
          ? spaceSurfaceBounds(
              surfaceStage,
              full ? fullRegions : regions,
              surfaceKeepouts,
            )
          : node.getBoundingClientRect();
        const visible =
          safe &&
          !!b &&
          decorationFits(
            b,
            surfaceStage,
            node.dataset.decorationLayer === 'foreground',
            surfaceKeepouts,
          );
        if (visible && b)
          publishedBounds.set(node.dataset.hookDecorationKey!, b);
        else publishedBounds.delete(node.dataset.hookDecorationKey!);
        entries.push({
          key: node.dataset.hookDecorationKey!,
          bounds: visible
            ? {
                x: Math.ceil(b!.left),
                y: Math.ceil(b!.top),
                width: Math.floor(b!.width),
                height: Math.floor(b!.height),
              }
            : null,
        });
      }
      void browser.visualRequest({ action: 'layout', entries }).catch(() => {});
    };
    const schedule = () => {
      if (frame === undefined) frame = requestAnimationFrame(publish);
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(area);
    resize.observe(root);
    const popupSelector =
      '[data-radix-popper-content-wrapper],.rt-BaseDialogOverlay,[data-native-overlay-content]';
    const changes = new MutationObserver((records) => {
      if (
        records.some(
          (record) =>
            area.contains(record.target) ||
            (record.target instanceof Element &&
              record.target.closest(popupSelector)) ||
            [...record.addedNodes, ...record.removedNodes].some(
              (node) =>
                node instanceof Element &&
                (node.matches(popupSelector) ||
                  node.querySelector(popupSelector)),
            ),
        )
      )
        schedule();
    });
    changes.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden', 'aria-expanded'],
    });
    let pointerFrame: number | undefined, last: PointerEvent | undefined;
    const pointer = (event: Event) => {
      if (suspended || hidden || reduced) return;
      last = event as PointerEvent;
      if (pointerFrame !== undefined) return;
      pointerFrame = requestAnimationFrame(() => {
        pointerFrame = undefined;
        if (!last) return;
        for (const node of root.querySelectorAll<HTMLElement>(
          '[data-hook-decoration-key]',
        )) {
          const entry = state.decorations.find(
            (e) => e.key === node.dataset.hookDecorationKey,
          );
          if (!entry?.value.events?.includes('pointer')) continue;
          const b = publishedBounds.get(entry.key);
          if (!b) continue;
          const width = entry.value.size?.width || 64,
            height = entry.value.size?.height || 64;
          void browser
            .visualRequest({
              action: 'event',
              key: entry.key,
              type: 'pointer',
              value: {
                x: Math.max(
                  0,
                  Math.min(width, ((last.clientX - b.left) * width) / b.width),
                ),
                y: Math.max(
                  0,
                  Math.min(
                    height,
                    ((last.clientY - b.top) * height) / b.height,
                  ),
                ),
              },
            })
            .catch(() => {});
        }
      });
    };
    area.addEventListener('pointermove', pointer, { passive: true });
    window.addEventListener('focus', schedule);
    schedule();
    return () => {
      resize.disconnect();
      changes.disconnect();
      area.removeEventListener('pointermove', pointer);
      window.removeEventListener('focus', schedule);
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (pointerFrame !== undefined) cancelAnimationFrame(pointerFrame);
      void browser
        .visualRequest({ action: 'layout', entries: [] })
        .catch(() => {});
    };
  }, [groupId, suspended, hidden, reduced, nativeLayoutKey]);
  const appearances = state.appearances.filter(
    (entry) => (entry.scope === 'workspace' || entry.groupId === groupId),
  );
  const match = matchedPanel(theme.appearance, theme.frame);
  const css = (match ? appearanceStyleRule(match, theme, true) : '') +
    [...(theme.appearance?.appearances || []), ...appearances.map(entry => entry.value)]
    .map(value => appearanceStyleRule(value, theme))
    .join('\n');
  const frame = appearances.some((entry) => entry.value.target === 'frame') || theme.appearance?.appearances.some(value => value.target === 'frame');
  useEffect(() => {
    const workspace = document.querySelector('.workspace');
    if (frame) workspace?.setAttribute('data-hook-frame', '');
    else workspace?.removeAttribute('data-hook-frame');
    return () => workspace?.removeAttribute('data-hook-frame');
  }, [frame]);
  const widget = state.decorations.find(
    (e) => (e.scope === 'workspace' || e.groupId === groupId) && e.value.surface?.interactive,
  );
  const widgetAccess = (attention: boolean) => {
    if (widget)
      void browser
        .visualRequest({
          action: 'event',
          key: widget.key,
          type: 'surface-attention',
          value: attention,
        })
        .catch(() => {});
  };
  return (
    <>
      {createPortal(<style data-hook-appearance>{css}</style>, document.head)}
      {widget && !suspended && controlsHost && createPortal(
        <div
          className="hook-space-access"
          role="toolbar"
          aria-label="Space widget controls"
        >
          <ChromeIconButton
            icon={LayoutGrid}
            label="Show widgets"
            onClick={() => widgetAccess(false)}
          />
          <ChromeIconButton
            icon={ListTree}
            label="Show tabs"
            onClick={() => widgetAccess(true)}
          />
        </div>,
        controlsHost,
      )}
      <div
        ref={stage}
        className="hook-decoration-stage"
        data-content-overlay={
          state.decorations.some(
            (e) =>
              (e.scope === 'workspace' || e.groupId === groupId) &&
              (e.value.overlay ||
                e.value.effect ||
                e.value.layer === 'foreground'),
          ) || undefined
        }
        aria-hidden="true"
        hidden={suspended}
      >
        {state.decorations
          .filter((entry) => (entry.scope === 'workspace' || entry.groupId === groupId))
          .map((entry) => (
            <Decoration
              key={entry.key + (entry.url || '')}
              value={entry.value}
              nativeKey={entry.url ? entry.key : undefined}
              paused={suspended || reduced || hidden}
            />
          ))}
      </div>
    </>
  );
}
