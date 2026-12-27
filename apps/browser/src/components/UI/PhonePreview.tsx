import type { DeviceFrames } from './DeviceFrames';
import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Maximize, Minus, Plus, Box, RectangleVertical } from 'lucide-react';
import { AIAurora } from './AIAurora';
import { ChromeIconButton } from './ChromeIconButton';
import { usePhoneKeyboard } from './PhoneKeyboard';
import type { Phone, PhoneKey } from '../../browser/devices';

const viewKey = 'kudium-device-preview-view';
const levels = [50, 75, 100, 125, 150, 175, 200, 250, 300];
const fit = levels.indexOf(100);
const fraction = (value: number) => Math.min(0.999999, Math.max(0, value));

export function PhonePreview({
  platform,
  image,
  frames,
  captured,
  pending,
  stale,
  aiWorking = false,
  onTap,
  onTouch,
  onScrollSegment,
  onWheelScroll,
  onKey,
  onSwipe,
  children,
}: {
  platform: Phone['platform'];
  image: string;
  frames: DeviceFrames;
  captured: boolean;
  pending: boolean;
  stale: boolean;
  aiWorking?: boolean;
  onWheelScroll?: (direction: 'up' | 'down') => void;
  onScrollSegment?: (x: number, y: number, endY: number) => boolean;
  onTouch?: (phase: 'begin' | 'move' | 'end', x: number, y: number) => void;
  onTap: (x: number, y: number) => Promise<boolean>;
  onKey: (key: PhoneKey | { key: 'backspace' }) => Promise<boolean>;
  onSwipe: (x: number, y: number, endX: number, endY: number) => void;
  children: ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [level, setLevel] = useState(fit);
  const [flat, setFlat] = useState(() => {
    try {
      return localStorage.getItem(viewKey) === 'flat';
    } catch {
      return false;
    }
  });
  const [ratio, setRatio] = useState(0);
  useLayoutEffect(() => {
    frames.onRatio = setRatio;
    return () => {
      frames.onRatio = undefined;
    };
  }, [frames]);
  const center = useRef({ x: 0.5, y: 0.5 });
  const zoom = (next: number) => {
    const view = viewport.current;
    if (!view || next < 0 || next >= levels.length) return;
    center.current = {
      x: (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth,
      y: (view.scrollTop + view.clientHeight / 2) / view.scrollHeight,
    };
    setLevel(next);
  };
  const chooseView = (next: boolean) => {
    zoom(level);
    setFlat(next);
    try {
      localStorage.setItem(viewKey, next ? 'flat' : '3d');
    } catch {
      /* The current preview still works without storage. */
    }
  };
  useLayoutEffect(() => {
    const view = viewport.current;
    if (!view) return;
    view.scrollLeft =
      center.current.x * view.scrollWidth - view.clientWidth / 2;
    view.scrollTop =
      center.current.y * view.scrollHeight - view.clientHeight / 2;
  }, [level, ratio, flat]);

  const landscape = ratio > 1;
  const interactive = !captured && !pending && !stale;
  const typing = usePhoneKeyboard(interactive && !!ratio, onKey);
  const pan = useRef<
    | {
        x: number;
        y: number;
        left: number;
        top: number;
        moved: boolean;
        local: boolean;
        pointerId: number;
        direct?: typeof onTouch;
        scrollY?: number;
        last?: { x: number; y: number };
        rect: DOMRect;
      }
    | undefined
  >(undefined);
  const contact = useRef<HTMLSpanElement>(null);
  const feedback = (x: number, y: number, rect: DOMRect) => {
    const dot = contact.current;
    if (!dot) return;
    dot.style.transform =
      'translate3d(' +
      Math.min(rect.width, Math.max(0, x - rect.left)) +
      'px,' +
      Math.min(rect.height, Math.max(0, y - rect.top)) +
      'px,0)';
    dot.classList.add('pressed');
  };
  const moveFrame = useRef<number | undefined>(undefined);
  const release = () => {
    const start = pan.current;
    if (start?.last && start.direct) {
      start.direct('end', start.last.x, start.last.y);
      start.last = undefined;
    }
    if (moveFrame.current !== undefined)
      cancelAnimationFrame(moveFrame.current);
    moveFrame.current = undefined;
    contact.current?.classList.remove('pressed');
  };
  const wheel = useRef({ x: 0, y: 0, last: 0, sentAt: -Infinity });
  useLayoutEffect(() => {
    release();
    pan.current = undefined;
    wheel.current = { x: 0, y: 0, last: 0, sentAt: -Infinity };
    return release;
  }, [interactive, ratio, level, !!onScrollSegment]);
  return (
    <div className="phone-preview" data-flat={flat || undefined}>
      <div
        className="phone-screen"
        ref={viewport}
        tabIndex={level > fit ? 0 : -1}
        data-zoomed={level > fit || undefined}
        role="region"
        aria-label="Phone display"
      >
        <div
          className="phone-stage"
          style={
            {
              '--screen-ratio': ratio || 0.46,
              '--screen-zoom': levels[level] / 100,
            } as CSSProperties
          }
        >
          <div
            className="phone-body"
            data-platform={platform}
            data-landscape={landscape || undefined}
            style={{ visibility: ratio ? 'visible' : 'hidden' }}
          >
            <div className="phone-glass">
              {typing.keyboard}
              <img
                draggable={false}
                alt={captured ? 'Captured screen' : 'Phone preview'}
                ref={captured ? undefined : frames.attach}
                src={captured ? 'data:image/jpeg;base64,' + image : undefined}
                onError={captured ? undefined : frames.failed}
                onLoad={({ currentTarget: img }) => {
                  if (
                    img.naturalHeight &&
                    ratio !== img.naturalWidth / img.naturalHeight
                  )
                    setRatio(img.naturalWidth / img.naturalHeight);
                  if (!captured) frames.decoded();
                }}
                onPointerDown={(event) => {
                  release();
                  pan.current = undefined;
                  const view = viewport.current;
                  if (
                    !view ||
                    (!interactive && level <= fit) ||
                    event.button !== 0 ||
                    !event.isPrimary
                  )
                    return;
                  typing.stop();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  pan.current = {
                    x: event.clientX,
                    y: event.clientY,
                    left: view.scrollLeft,
                    top: view.scrollTop,
                    moved: false,
                    local: level > fit && (!interactive || event.shiftKey),
                    pointerId: event.pointerId,
                    direct: onTouch,
                    rect: event.currentTarget.getBoundingClientRect(),
                  };
                  if (!pan.current.local)
                    feedback(event.clientX, event.clientY, pan.current.rect);
                }}
                onPointerMove={(event) => {
                  const start = pan.current;
                  const view = viewport.current;
                  if (
                    !view ||
                    !start ||
                    !event.currentTarget.hasPointerCapture(event.pointerId)
                  )
                    return;
                  const dx = event.clientX - start.x,
                    dy = event.clientY - start.y;
                  if (!start.moved && Math.hypot(dx, dy) < 4) return;
                  start.moved = true;
                  if (!start.local) {
                    const { clientX, clientY } = event;
                    if (moveFrame.current !== undefined)
                      cancelAnimationFrame(moveFrame.current);
                    moveFrame.current = requestAnimationFrame(() => {
                      moveFrame.current = undefined;
                      feedback(clientX, clientY, start.rect);
                      // XCTest accepts complete gestures only. Send deliberate
                      // vertical movement in bounded segments while held.
                      if (
                        onScrollSegment &&
                        !start.direct &&
                        start.rect.height &&
                        start.rect.width
                      ) {
                        const { left, top, width, height } = start.rect;
                        const fromY = start.scrollY ?? start.y;
                        const distance = clientY - fromY;
                        // Start earlier, then retain the longer stride so a
                        // sustained drag does not flood the XCTest runner.
                        const threshold =
                          start.scrollY === undefined
                            ? Math.max(24, height * 0.06)
                            : Math.max(32, height * 0.12);
                        if (
                          Math.abs(distance) >= threshold &&
                          Math.abs(clientX - start.x) <
                            Math.abs(distance) * 0.4 &&
                          clientY >= top &&
                          clientY <= top + height
                        ) {
                          const x = fraction((start.x - left) / width);
                          if (
                            onScrollSegment(
                              x,
                              fraction((fromY - top) / height),
                              fraction((clientY - top) / height),
                            )
                          )
                            start.scrollY = clientY;
                        }
                      }
                      if (
                        start.direct &&
                        start.rect.width &&
                        start.rect.height
                      ) {
                        const { left, top, width, height } = start.rect;
                        if (!start.last)
                          start.direct(
                            'begin',
                            fraction((start.x - left) / width),
                            fraction((start.y - top) / height),
                          );
                        const x = fraction((clientX - left) / width),
                          y = fraction((clientY - top) / height);
                        start.last = { x, y };
                        start.direct('move', x, y);
                      }
                    });
                    return;
                  }
                  view.scrollLeft = start.left - dx;
                  view.scrollTop = start.top - dy;
                }}
                onLostPointerCapture={release}
                onPointerCancel={() => {
                  release();
                  pan.current = undefined;
                }}
                onPointerUp={(event) => {
                  const start = pan.current;
                  if (!start || start.pointerId !== event.pointerId) return;
                  if (start.last) {
                    const { left, top, width, height } = start.rect;
                    start.last = {
                      x: fraction((event.clientX - left) / width),
                      y: fraction((event.clientY - top) / height),
                    };
                    release();
                    return;
                  }
                  release();
                  if (
                    Math.hypot(
                      event.clientX - start.x,
                      event.clientY - start.y,
                    ) >= 4
                  )
                    start.moved = true;
                  if (
                    !interactive ||
                    start.local ||
                    !start.moved ||
                    start.scrollY !== undefined
                  )
                    return;
                  const { left, top, width, height } = start.rect;
                  if (!width || !height) return;
                  const x = fraction((start.x - left) / width),
                    y = fraction((start.y - top) / height);
                  const endX = fraction((event.clientX - left) / width),
                    endY = fraction((event.clientY - top) / height);
                  if (x !== endX || y !== endY) onSwipe(x, y, endX, endY);
                }}
                onWheel={(event) => {
                  if (
                    !interactive ||
                    level > fit ||
                    event.ctrlKey ||
                    event.metaKey
                  )
                    return;
                  typing.stop();
                  event.stopPropagation();
                  // Coalesce trackpad momentum, but keep accepting sustained scrolling
                  // and immediate reversals without waiting for a gap in input.
                  const w = wheel.current;
                  if (event.timeStamp - w.last > 125) {
                    w.x = 0;
                    w.y = 0;
                    w.sentAt = -Infinity;
                  }
                  w.last = event.timeStamp;

                  const units = event.deltaMode === 0 ? 1 : 32;
                  const dx = event.deltaX * units,
                    dy = event.deltaY * units;
                  if (Number.isFinite(w.sentAt)) {
                    const reversed =
                      Math.abs(dy) > Math.abs(dx) ? dy * w.y < 0 : dx * w.x < 0;
                    if (
                      !reversed &&
                      (event.timeStamp - w.sentAt < 155 ||
                        Math.max(Math.abs(dx), Math.abs(dy)) < 6)
                    )
                      return;
                    w.x = w.y = 0;
                    w.sentAt = -Infinity;
                  }
                  w.x += dx;
                  w.y += dy;
                  if (Math.max(Math.abs(w.x), Math.abs(w.y)) < 12) return;
                  w.sentAt = event.timeStamp;
                  if (Math.abs(w.y) >= Math.abs(w.x)) {
                    // The iPhone bridge selects a controlled path or the
                    // directional fallback using current display geometry.
                    if (onWheelScroll) {
                      onWheelScroll(w.y > 0 ? 'down' : 'up');
                      return;
                    }
                    const dy = Math.sign(w.y) * 0.15;
                    onSwipe(0.5, 0.5 + dy, 0.5, 0.5 - dy);
                  } else {
                    const dx = Math.sign(w.x) * 0.19;
                    onSwipe(0.5 + dx, 0.5, 0.5 - dx, 0.5);
                  }
                }}
                onClick={
                  interactive
                    ? (event) => {
                        if (pan.current?.moved || pan.current?.local) return;
                        const rect =
                          event.currentTarget.getBoundingClientRect();
                        void typing.start(
                          onTap(
                            fraction((event.clientX - rect.left) / rect.width),
                            fraction((event.clientY - rect.top) / rect.height),
                          ),
                        );
                      }
                    : undefined
                }
              />
              {!captured && (
                <canvas hidden aria-hidden ref={frames.attachCanvas} />
              )}
              <span className="phone-contact-layer" aria-hidden>
                <span className="phone-contact" ref={contact} />
              </span>
              {aiWorking && (
                <AIAurora
                  radius="var(--corner)"
                  edge="clamp(14px, calc(var(--short) * .1), 34px)"
                />
              )}
            </div>
          </div>
        </div>
        {!ratio && <span role="status">Waiting for screen…</span>}
      </div>
      <footer className="phone-controls" aria-label="Preview controls">
        <div className="phone-views" role="group" aria-label="Preview style">
          <ChromeIconButton
            label="3D view"
            icon={Box}
            aria-pressed={!flat}
            onClick={() => chooseView(false)}
          />
          <ChromeIconButton
            label="Flat view"
            icon={RectangleVertical}
            aria-pressed={flat}
            onClick={() => chooseView(true)}
          />
        </div>
        <div
          className="phone-zoom"
          role="group"
          aria-label="Preview zoom"
          title={
            level > fit && interactive
              ? 'Drag to swipe. Shift-drag or scroll to pan.'
              : undefined
          }
        >
          <ChromeIconButton
            label="Zoom in"
            icon={Plus}
            disabled={!ratio || level === levels.length - 1}
            onClick={() => zoom(level + 1)}
          />
          <output aria-label="Zoom level">{levels[level]}%</output>
          <ChromeIconButton
            label="Zoom out"
            icon={Minus}
            disabled={!ratio || level === 0}
            onClick={() => zoom(level - 1)}
          />
          <ChromeIconButton
            label="Fit to panel"
            icon={Maximize}
            disabled={level === fit}
            onClick={() => zoom(fit)}
          />
        </div>
        <div
          className="phone-actions"
          role="group"
          aria-label={captured ? 'Screenshot' : 'Phone controls'}
        >
          {children}
        </div>
      </footer>
    </div>
  );
}
