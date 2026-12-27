import { matchedPanel, panelModeFor, withPanelMode, emptyWorkspaceAppearance, resolveWorkspaceAppearance, safeWorkspaceAppearance, validateWorkspaceAppearance, workspaceThemePreset } from '../browser/workspaceAppearance';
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

test('panels follow the resolved frame without duplicating saved assets', () => {
  const browser = workspaceThemePreset('forest');
  const space = workspaceThemePreset('aurora');
  expect(panelModeFor(emptyWorkspaceAppearance())).toBe('default');
  expect(panelModeFor(space)).toBe('match');
  expect(matchedPanel(resolveWorkspaceAppearance(browser, space), '#112233')?.background)
    .toBe(space.appearances[0].background);
  const match = withPanelMode(emptyWorkspaceAppearance(), 'match');
  expect(matchedPanel(match, '#112233')?.background).toEqual({ color: '#112233' });
  expect(matchedPanel(resolveWorkspaceAppearance(browser, match), '#112233')?.background)
    .toEqual(browser.appearances[0].background);
  expect(validateWorkspaceAppearance(JSON.parse(JSON.stringify(match)))).toEqual(match);
  expect(match.appearances).toHaveLength(0);
  expect(safeWorkspaceAppearance({ ...space, panelMode: 'unsupported' })).toBeUndefined();
});

test('explicit panel choices override inherited color, preserving borders and hooks', () => {
  const browser = withPanelMode(workspaceThemePreset('forest'), 'custom', '#123456');
  browser.appearances[1].borderRadius = 8;
  expect(panelModeFor(resolveWorkspaceAppearance(browser, emptyWorkspaceAppearance()))).toBe('custom');
  const space = withPanelMode(workspaceThemePreset('aurora'), 'default');
  const result = resolveWorkspaceAppearance(browser, space)!;
  expect(panelModeFor(result)).toBe('default');
  expect(matchedPanel(result, '#111111')).toBeUndefined();
  expect(result.appearances.find(item => item.target === 'panels')).toEqual({ target: 'panels', borderRadius: 8 });
  const custom = withPanelMode(space, 'custom', '#314159');
  const restored = validateWorkspaceAppearance(JSON.parse(JSON.stringify(custom)));
  expect(panelModeFor(restored)).toBe('custom');
  expect(restored.appearances[1].background).toEqual({ color: '#314159' });
  expect(withPanelMode(restored, 'match').appearances).toEqual(space.appearances);
  expect(browser.appearances[1].background).toEqual({ color: '#123456' });
});
