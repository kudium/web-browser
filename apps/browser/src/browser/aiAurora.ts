/**
 * The one drawing of "AI is working here". The page overlay and React surfaces
 * both render this class. A host sets --ai-aurora-color to its accent and may
 * adjust --ai-aurora-edge (how far the light reaches in) and border-radius.
 */
export const AI_AURORA_CLASS = 'ai-aurora';
const tint = (color: string) =>
  `color-mix(in srgb,${color} 70%,var(--ai-aurora-color))`;
export const AI_AURORA_CSS = `
@property --ai-aurora-orbit{syntax:"<angle>";initial-value:0deg;inherits:false}
.ai-aurora{--ai-aurora-glow:color-mix(in srgb,var(--ai-aurora-color) 58%,white);position:absolute;inset:0;overflow:hidden;pointer-events:none;animation:ai-aurora-arrive 700ms ease-out}
.ai-aurora:before,.ai-aurora:after{content:"";position:absolute;inset:-2px;border-radius:inherit;pointer-events:none;mask:linear-gradient(to bottom,#000,transparent var(--ai-aurora-edge,34px),transparent calc(100% - var(--ai-aurora-edge,34px)),#000),linear-gradient(to right,#000,transparent var(--ai-aurora-edge,34px),transparent calc(100% - var(--ai-aurora-edge,34px)),#000);mask-composite:add}
.ai-aurora:before{background:conic-gradient(from var(--ai-aurora-orbit),${['#68ddd0', '#8ce3af', '#e9d99a', '#f1a6be', '#c3a0ee', '#8caff0', '#68ddd0'].map(tint).join(',')});filter:blur(9px);opacity:.48;animation:ai-aurora-orbit 18s linear infinite reverse,ai-aurora-pulse 10s ease-in-out infinite}
.ai-aurora:after{background:conic-gradient(from var(--ai-aurora-orbit),transparent 0deg 205deg,color-mix(in srgb,var(--ai-aurora-color) 40%,transparent) 240deg,var(--ai-aurora-color) 270deg,var(--ai-aurora-glow) 284deg,color-mix(in srgb,var(--ai-aurora-color) 70%,transparent) 300deg,transparent 324deg 360deg);filter:blur(6px);opacity:.98;animation:ai-aurora-orbit 10s linear infinite}
@keyframes ai-aurora-orbit{to{--ai-aurora-orbit:360deg}}
@keyframes ai-aurora-pulse{50%{opacity:.38}}
@keyframes ai-aurora-arrive{from{opacity:0}to{opacity:1}}
@media(prefers-reduced-motion:reduce){.ai-aurora,.ai-aurora:before,.ai-aurora:after{animation:none!important}}
`;
