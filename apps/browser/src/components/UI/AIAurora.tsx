import type { CSSProperties } from 'react';
import { AI_AURORA_CLASS, AI_AURORA_CSS } from '../../browser/aiAurora';

/**
 * Marks a native surface as in use by AI, with the same light as a web page.
 * Place it last inside a positioned element. It never takes input.
 */
export function AIAurora({ radius, edge }: { radius?: string; edge?: string }) {
  return (
    <>
      <style>{AI_AURORA_CSS}</style>
      <span
        className={AI_AURORA_CLASS}
        aria-hidden="true"
        style={
          {
            borderRadius: radius,
            '--ai-aurora-color': 'var(--accent-9)',
            '--ai-aurora-edge': edge,
          } as CSSProperties
        }
      />
    </>
  );
}
