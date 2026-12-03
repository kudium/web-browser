import { emptyWorkspaceAppearance, resolveWorkspaceAppearance, safeWorkspaceAppearance, validateWorkspaceAppearance, workspaceThemePreset } from '../browser/workspaceAppearance';
import { resolveAppTheme } from '../utils/appTheme';

test('saved space properties override browser properties while inheriting panels', () => {
  const browser = workspaceThemePreset('aurora');
  browser.appearances.push({ target: 'panels', background: { color: '#123456' }, borderRadius: 8 });
  const space = workspaceThemePreset('forest');
  const result = resolveWorkspaceAppearance(browser, space)!;
  expect(result.appearances.find(value => value.target === 'frame')?.background).toEqual(space.appearances[0].background);
  expect(result.appearances.find(value => value.target === 'panels')?.borderRadius).toBe(8);
});

test('page navigation, unloaded tabs and restart keep saved appearance', () => {
  const browser = workspaceThemePreset('dusk');
  const space = { id: 'work', color: 'iris' as const, useWebsiteColors: true };
  expect(resolveAppTheme(space, '#123456', browser).appearance).toEqual(resolveAppTheme(space, undefined, browser).appearance);
  const saved = JSON.parse(JSON.stringify(browser));
  expect(validateWorkspaceAppearance(saved)).toEqual(browser);
  expect(resolveAppTheme(space, undefined, saved).appearance).toEqual(browser);
});

test('default migration preserves original colors and invalid saved values fail closed', () => {
  expect(resolveAppTheme({ color: 'red' }).frame).toBe('#df6363');
  expect(safeWorkspaceAppearance({ version: 8 })).toBeUndefined();
  expect(() => validateWorkspaceAppearance({ ...emptyWorkspaceAppearance(), css: 'body{display:none}' })).toThrow();
});

test('rejects remote assets, arbitrary selectors and unsafe scripted scenes', () => {
  expect(() => validateWorkspaceAppearance({ ...emptyWorkspaceAppearance(), appearances: [{ target: 'frame', background: { image: { asset: 'https://tracking.example/image.png' } } }] })).toThrow();
  expect(() => validateWorkspaceAppearance({ ...emptyWorkspaceAppearance(), appearances: [{ target: 'input' }] })).toThrow();
  const hook = { id: 'cat', name: 'Cat', enabled: true, source: '', visuals: { appearances: [], decorations: [{ id: 'cat', target: 'space', renderer: 'trusted', script: 'run()' }] } };
  expect(() => validateWorkspaceAppearance({ ...emptyWorkspaceAppearance(), hooks: [hook] })).toThrow();
});

test('space backgrounds retain browser hooks and disabled definitions retain their source', () => {
  const browser = workspaceThemePreset('aurora');
  browser.hooks = [{ id: 'forest', name: 'Forest', source: 'await context.appearance.reset();', enabled: false, visuals: { appearances: [], decorations: [] } }];
  const merged = resolveWorkspaceAppearance(browser, workspaceThemePreset('sand'))!;
  expect(merged.hooks).toEqual(browser.hooks);
  expect(validateWorkspaceAppearance(JSON.parse(JSON.stringify(merged))).hooks[0].enabled).toBe(false);
});
