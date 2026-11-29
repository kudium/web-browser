import { type CSSProperties, useEffect, useRef, useState } from 'react';
import type { DecorationOverlayUpdate } from '../../utils/decorationOverlay';
/** Compatibility illustration. Cover/lifecycle live in the shared decoration overlay. */
export function GluttonDecoration({
  update,
  paused,
}: {
  update: DecorationOverlayUpdate;
  paused: boolean;
}) {
  const [spitting, setSpitting] = useState(false),
    previous = useRef(0);
  useEffect(() => {
    const wasEating = previous.current > 0;
    previous.current = update.progress;
    if (!update.attention || !wasEating || paused) {
      setSpitting(false);
      return undefined;
    }
    setSpitting(true);
    const timer = setTimeout(() => setSpitting(false), 600);
    return () => clearTimeout(timer);
  }, [update.attention, update.progress, paused]);
  const phase = paused
    ? 'idle'
    : update.attention
      ? spitting
        ? 'spitting'
        : 'idle'
      : update.progress >= 1
        ? 'full'
        : update.progress > 0
          ? 'eating'
          : 'idle';
  return (
    <svg
      className="glutton-character"
      data-phase={phase}
      style={{ '--glutton-growth': 1 + update.progress * 0.4 } as CSSProperties}
      viewBox="0 0 128 128"
      aria-hidden="true"
    >
      <ellipse cx="64" cy="116" rx="35" ry="5" fill="#102b29" opacity=".18" />
      <g className="glutton-body">
        <circle cx="39" cy="39" r="13" fill="#d89045" />
        <circle cx="89" cy="39" r="13" fill="#d89045" />
        <circle cx="39" cy="39" r="7" fill="#efb1a0" />
        <circle cx="89" cy="39" r="7" fill="#efb1a0" />
        <ellipse cx="64" cy="77" rx="32" ry="37" fill="#eca75c" />
        <ellipse cx="64" cy="90" rx="22" ry="23" fill="#ffe1ad" />
        <ellipse cx="42" cy="111" rx="10" ry="5" fill="#d89045" />
        <ellipse cx="86" cy="111" rx="10" ry="5" fill="#d89045" />
        <circle cx="48" cy="62" r="4" fill="#26352e" />
        <circle cx="80" cy="62" r="4" fill="#26352e" />
        <circle cx="49" cy="61" r="1" fill="#ffffff" />
        <circle cx="81" cy="61" r="1" fill="#ffffff" />
        <ellipse cx="40" cy="75" rx="8" ry="5" fill="#e98575" opacity=".65" />
        <ellipse cx="88" cy="75" rx="8" ry="5" fill="#e98575" opacity=".65" />
        <path d="M59 70 Q64 66 69 70 L64 74 Z" fill="#a85e54" />
        <ellipse
          className="glutton-mouth"
          cx="64"
          cy="81"
          rx="11"
          ry="9"
          fill="#55352b"
        />
        <path d="M58 85 Q64 79 70 85 Q64 91 58 85" fill="#ee9689" />
        <ellipse cx="33" cy="87" rx="7" ry="10" fill="#d89045" />
        <ellipse cx="95" cy="87" rx="7" ry="10" fill="#d89045" />
      </g>
      {[22, 44, 66, 88, 106].map((x, index) => (
        <g
          key={x}
          className="glutton-crumb"
          style={{ '--crumb-delay': `${index * 55}ms` } as CSSProperties}
        >
          <rect
            x={x - 7}
            y={8 + (index % 2) * 12}
            width="14"
            height="10"
            rx="3"
            fill={index % 2 ? '#81c7ba' : '#f2d188'}
          />
          <path
            d={`M${x - 3} ${13 + (index % 2) * 12}h6`}
            stroke="#ffffff"
            strokeWidth="1.5"
          />
        </g>
      ))}
    </svg>
  );
}
