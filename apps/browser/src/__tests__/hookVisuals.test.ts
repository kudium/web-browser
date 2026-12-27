import {
  appearanceBackground,
  validateHookAppearance,
  validateHookDecoration,
  validateVisualAsset,
} from '../browser/hookVisuals';
import { hookVisualExamples } from '../../../../packages/hooks/visual-examples';
import { pageHookBody } from '../../../../packages/hooks/runtime';
import { decorationDocument } from '../main/hookDecorationDocument';
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
it('rejects CSS injection, privileged targets and unexpected properties', () => {
  for (const value of [
    { target: 'body' },
    { target: { panel: 'permissions' } },
    { target: 'frame', background: { color: 'red;display:none' } },
    {
      target: 'frame',
      background: {
        gradient: {
          angle: 90,
          colors: ['#ffffff', 'url(https://evil.example)'],
        },
      },
    },
    { target: 'frame', css: 'button{display:none}' },
    { target: 'panels', borderRadius: 100 },
    {
      target: 'frame',
      background: { image: { asset: 'file:///private.png' } },
    },
  ])
    expect(() => validateHookAppearance(value)).toThrow();
  expect(
    validateHookAppearance({
      target: { panel: 'assistant' },
      background: { color: '#243b38' },
      borderRadius: 12,
    }),
  ).toEqual({
    target: { panel: 'assistant' },
    background: { color: '#243b38' },
    borderRadius: 12,
  });
});
it('accepts raster signatures and rejects remote URLs, SVG and mismatched bytes', () => {
  expect(() => validateVisualAsset(png)).not.toThrow();
  for (const value of [
    'https://example.com/cat.png',
    'data:image/svg+xml;base64,PHN2Zz4=',
    png.replace('/png;', '/jpeg;'),
    'data:image/png;base64,YWJj',
    'data:image/png;base64,' + 'A'.repeat(350001),
  ])
    expect(() => validateVisualAsset(value)).toThrow();
});
it('bounds scene dimensions, scripts and event capabilities', () => {
  for (const value of [
    { id: 'x', target: 'frame', asset: png },
    {
      id: 'x',
      target: 'space',
      asset: png,
      size: { width: 10000, height: 64 },
    },
    { id: 'x', target: 'space', asset: png, size: null },
    { id: 'x', target: 'space', renderer: 'webgl', script: 'x'.repeat(32769) },
    {
      id: 'x',
      target: 'space',
      renderer: 'webgl',
      script: 'x',
      events: ['cookies'],
    },
    { id: 'x', target: 'space', renderer: 'webgl', entry: 'file:///script.js' },
  ])
    expect(() => validateHookDecoration(value)).toThrow();
});
it('ships runnable examples using only accepted API inputs and isolated script capabilities', async () => {
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
  for (const example of hookVisualExamples) {
    let calls = 0;
    const style = {colorScheme:'normal'};
    const cleanup: Array<() => void> = [];
    await new AsyncFunction('context', pageHookBody(example.source))({
      document: {documentElement:{style}},
      onCleanup: (callback: () => void) => cleanup.push(callback),
      ambient: {
        current: {brightness:0.1},
        onChange: (callback: (value:{brightness:number}) => void) => {
          expect(style.colorScheme).toBe('dark');
          callback({brightness:0.5});
          expect(style.colorScheme).toBe('dark');
          callback({brightness:0.9});
          expect(style.colorScheme).toBe('light');
          calls++;
        },
      },
      appearance: {
        set: (value: unknown) => {
          validateHookAppearance(value);
          calls++;
        },
      },
      decorations: {
        add: (value: unknown) => {
          const scene = validateHookDecoration(value);
          if (scene.script) new Function('scene', 'THREE', scene.script);
          calls++;
        },
      },
    });
    expect(calls).toBeGreaterThan(0);
    cleanup.forEach(dispose => dispose());
    expect(style.colorScheme).toBe('normal');
  }
});
it('keeps scene documents nonce-protected and escapes script terminators', () => {
  const doc = decorationDocument(
    {
      id: 'x',
      target: 'space',
      renderer: 'canvas',
      script: 'console.log("</script><script>evil()</script>")',
    },
    '',
  );
  expect(doc.csp).toContain("connect-src 'none'");
  expect(doc.csp).toContain("frame-src 'none'");
  expect(doc.csp).toContain("worker-src 'none'");
  expect(
    new DOMParser()
      .parseFromString(doc.html, 'text/html')
      .querySelectorAll('script'),
  ).toHaveLength(1);
  expect(doc.html).toContain('<\\/script>');
});

it('blends image opacity over its background color consistently for native and React panels', () => {
  const style = appearanceBackground(
    { color: '#243b38', image: { asset: png, opacity: 0.5 } },
    '#000000',
  );
  expect(style.backgroundImage).toBe(
    `linear-gradient(#243b3880,#243b3880),url("${png}")`,
  );
  expect(
    appearanceBackground({ image: { asset: png, opacity: 0 } }, '#123456')
      .backgroundImage,
  ).toContain('#123456ff');
});
it('rejects oversized decoded images and autonomous animated raster formats', () => {
  const bytes = Buffer.from(png.split(',')[1], 'base64');
  bytes.writeUInt32BE(50000, 16);
  expect(() =>
    validateVisualAsset('data:image/png;base64,' + bytes.toString('base64')),
  ).toThrow('2048');
  const animated = Buffer.concat([
    Buffer.from(png.split(',')[1], 'base64'),
    Buffer.from([0, 0, 0, 0]),
    Buffer.from('acTL'),
    Buffer.alloc(4),
  ]);
  expect(() =>
    validateVisualAsset('data:image/png;base64,' + animated.toString('base64')),
  ).toThrow('animated');
  expect(() =>
    validateVisualAsset(
      'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==',
    ),
  ).toThrow('GIF');
});

it('measures script quota in UTF-8 bytes', () => {
  expect(() =>
    validateHookDecoration({
      id: 'unicode',
      target: 'space',
      renderer: 'canvas',
      script: '猫'.repeat(20000),
    }),
  ).toThrow('32 KiB');
});

it('accepts a bounded glutton preset without granting scripts, assets or DOM selectors', () => {
  const preset = {
    id: 'snacker',
    target: 'space',
    effect: { type: 'glutton', idleMs: 1500 },
  };
  expect(validateHookDecoration(preset)).toEqual(preset);
  for (const value of [
    { ...preset, effect: { type: 'unknown' } },
    { ...preset, effect: { type: 'glutton', selector: 'body' } },
    { ...preset, effect: { type: 'glutton', idleMs: 999 } },
    { ...preset, effect: { type: 'glutton', idleMs: 30001 } },
    { ...preset, asset: png },
    { ...preset, renderer: 'canvas', script: 'document.body.remove()' },
    { ...preset, events: ['pointer'] },
    { ...preset, animation: { preset: 'hop' } },
    { ...preset, size: { width: 95, height: 128 } },
  ])
    expect(() => validateHookDecoration(value)).toThrow();
});

it('supports a reusable overlay for raster, canvas and WebGL without custom app selectors', () => {
  for (const scene of [
    { asset: png },
    { renderer: 'canvas', script: 'void 0' },
    { renderer: 'webgl', script: 'void 0' },
  ])
    expect(() =>
      validateHookDecoration({
        id: 'x',
        target: 'space',
        ...scene,
        overlay: { idleMs: 4000, stepMs: 2800 },
        events: ['overlay-changed'],
      }),
    ).not.toThrow();
  for (const overlay of [
    null,
    { selector: 'body' },
    { idleMs: 999 },
    { stepMs: 1199 },
    { stepMs: 10001 },
  ])
    expect(() =>
      validateHookDecoration({ id: 'x', target: 'space', asset: png, overlay }),
    ).toThrow();
});

it('allows opt-in foreground content overlap while preserving header, footer and viewport keep-outs', () => {
  const { decorationFits } = require('../browser/hookVisuals');
  const b = {
    left: 0,
    right: 240,
    top: 0,
    bottom: 180,
    width: 240,
    height: 180,
  };
  const control = {
    bounds: { left: 10, right: 30, top: 10, bottom: 30, width: 20, height: 20 },
    content: true,
  };
  expect(decorationFits(b, b, false, [control])).toBe(false);
  expect(decorationFits(b, b, true, [control])).toBe(true);
  expect(decorationFits(b, b, true, [{ ...control, content: false }])).toBe(
    false,
  );
  expect(decorationFits({ ...b, right: 241 }, b, true, [])).toBe(false);
  expect(decorationFits(b, b, true, Array(257).fill(control))).toBe(false);
  expect(() =>
    validateHookDecoration({
      id: 'x',
      target: 'space',
      layer: 'toolbar',
      renderer: 'canvas',
      script: 'void 0',
    }),
  ).toThrow('layer');
});

it('requires isolated scripted scenes for foreground control keep-outs', () => {
  expect(() =>
    validateHookDecoration({
      id: 'x',
      target: 'space',
      asset: png,
      layer: 'foreground',
    }),
  ).toThrow('isolated script');
  expect(() =>
    validateHookDecoration({
      id: 'x',
      target: 'space',
      renderer: 'canvas',
      script: 'void 0',
      layer: 'foreground',
    }),
  ).not.toThrow();
});

it('validates bounded HTML surfaces through the shared panel content model', () => {
  const value = {
    id: 'widgets',
    target: 'space',
    layer: 'foreground',
    renderer: 'html',
    surface: { type: 'space', interactive: true, restoreOnHover: false },
    content: {
      type: 'html',
      html: '<button>Calendar</button>',
      css: 'button{color:red}',
      script: 'scene.root.textContent="Today"',
    },
  };
  expect(validateHookDecoration(value)).toEqual(value);
  for (const changes of [
    { surface: undefined },
    { surface: { type: 'space', interactive: true, restoreOnHover: true } },
    { script: 'extra()' },
    { content: { type: 'html', html: 'x', images: [] } },
    { content: { type: 'html', html: 'x', data: {} } },
    { content: { type: 'html', html: 'x', script: 'x'.repeat(32769) } },
    { content: { type: 'html', html: '猫'.repeat(23000) } },
    { content: { type: 'html', html: 'x', arbitrary: 'body' } },
    { renderer: 'canvas' },
  ])
    expect(() => validateHookDecoration({ ...value, ...changes })).toThrow();
  const passive = { ...value, surface: { type: 'space-content' } };
  expect(() => validateHookDecoration(passive)).not.toThrow();
});
