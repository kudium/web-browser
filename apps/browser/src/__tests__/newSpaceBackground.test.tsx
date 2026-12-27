import { useState } from 'react';
import { SpaceSettingsForm } from '../components/UI/SpaceSettingsForm';
import { resolveAppTheme } from '../utils/appTheme';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import {
  matchedPanel,
  randomSpaceBackground,
  selectedBackground,
  workspaceThemePreset,
  workspaceThemePresets,
  validateWorkspaceAppearance,
} from '../browser/workspaceAppearance';
import { Spaces } from '../components/View/Settings/tabs/Spaces';
import { SpaceManager, newSpaceDefaults } from '../utils/SpaceManager';

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as any;
  Object.assign(window, {
    electron: { ipcRenderer: { sendMessage: jest.fn(), on: () => () => {} } },
  });
});
afterEach(() => {
  localStorage.clear();
  jest.restoreAllMocks();
});

test('all gradient presets survive validation and can be suggested without repeating', () => {
  const choices = workspaceThemePresets.filter((item) => item.colors.length);
  const random = jest.spyOn(Math, 'random');
  choices.forEach((entry, index) => {
    random.mockReturnValue((index + 0.5) / choices.length);
    const suggestion = randomSpaceBackground();
    expect(selectedBackground(validateWorkspaceAppearance(suggestion))).toBe(
      entry,
    );
    expect(selectedBackground(randomSpaceBackground(suggestion))).not.toBe(
      entry,
    );
  });
  expect(selectedBackground(workspaceThemePreset('default'))?.id).toBe(
    'default',
  );
});

test('Preferences keeps the suggestion while typing, saves the chosen preset and resets the next draft', () => {
  render(
    <Theme>
      <Spaces />
    </Theme>,
  );
  const name = screen.getByLabelText('New space name');
  const trigger = screen.getByLabelText('New space color');
  const first = trigger.title;
  expect(first).toMatch(/^Background: /);
  expect(first).not.toContain('Use browser theme');
  fireEvent.change(name, { target: { value: 'Studio' } });
  expect(trigger.title).toBe(first);
  fireEvent.click(trigger);
  fireEvent.click(screen.getByLabelText('Twilight background'));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(trigger).toHaveAttribute('title', 'Background: Twilight');
  fireEvent.click(screen.getByRole('button', { name: 'Create' }));
  const saved = SpaceManager.getAll().find((item) => item.name === 'Studio');
  expect(saved).toMatchObject(newSpaceDefaults(workspaceThemePreset('twilight')));
  expect(trigger.title).not.toBe('Background: Twilight');
  fireEvent.click(trigger);
  fireEvent.click(screen.getByLabelText('Use browser theme'));
  expect(trigger).toHaveAttribute('title', 'Background: Use browser theme');
});

test('gradient midpoint replaces stale solo colors, website color takes priority and reset restores saved solids', () => {
  const base = {
    color: 'iris' as const,
    customColor: '#ff0000',
    frameColor: '#102030',
    useWebsiteColors: true,
  };
  const forest = { ...base, appearance: workspaceThemePreset('forest') };
  expect(resolveAppTheme(forest)).toMatchObject({
    primary: '#2b4c44',
    frame: '#2b4c44',
  });
  expect(resolveAppTheme(forest, '#123456')).toMatchObject({
    primary: '#123456',
    frame: '#123456',
  });
  expect(
    resolveAppTheme({ ...base, appearance: workspaceThemePreset('lagoon') })
      .primary,
  ).toBe('#087b82');
  expect(resolveAppTheme(base)).toMatchObject({
    primary: '#ff0000',
    frame: '#102030',
  });
});

test('a solid space frame covers a browser gradient and supplies the fallback',()=>{
  const appearance=workspaceThemePreset('default');
  appearance.appearances=[{target:'frame',background:{color:'#245a49'}}];
  const theme=resolveAppTheme({color:'iris',customColor:'#ff0000',appearance},undefined,workspaceThemePreset('forest'));
  expect(theme.primary).toBe('#245a49');
  expect(theme.appearance?.appearances[0].background).toEqual({color:'#245a49'});
});

it('creates a Space once and saves later Apply edits to the same ID', () => {
  function Editor() {
    const [id, setId] = useState<string>();
    const [name, setName] = useState('');
    return (
      <SpaceSettingsForm
        value={{ name, color: 'iris', appearance: workspaceThemePreset('forest') }}
        creating={!id}
        onChange={patch => setName(patch.name ?? name)}
        onCancel={jest.fn()}
        onSave={(_, draft) => setId(SpaceManager.saveDraft(id, draft))}
      />
    );
  }
  const initial = SpaceManager.getAll().length;
  render(<Theme><Editor /></Theme>);
  const apply = screen.getByRole('button', { name: 'Apply' });
  expect(apply).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Space name'), { target: { value: 'Studio' } });
  fireEvent.click(apply);
  const id = SpaceManager.activeId();
  expect(SpaceManager.getAll().find(space => space.id === id)?.name).toBe('Studio');
  fireEvent.change(screen.getByLabelText('Space name'), { target: { value: 'Design' } });
  fireEvent.click(apply);
  expect(SpaceManager.getAll()).toHaveLength(initial + 1);
  expect(SpaceManager.getAll().find(space => space.id === id)?.name).toBe('Design');
});

it('saves a gradient default until website color arrives and preserves independent panel colors', () => {
  const draft = { name: 'Studio', color: 'iris' as const, useWebsiteColors: true, defaultGradient: 'forest' };
  const id = SpaceManager.saveDraft(undefined, draft);
  const saved = SpaceManager.getAll().find(space => space.id === id)!;
  expect(saved.defaultGradient).toBe('forest');
  const theme = resolveAppTheme(saved);
  const forest = workspaceThemePreset('forest').appearances[0].background;
  expect(theme.primary).toBe('#2b4c44');
  expect(theme.appearance?.appearances[0].background).toEqual(forest);
  expect(matchedPanel(theme.appearance, theme.frame)?.background).toEqual(forest);
  const page = resolveAppTheme(saved, '#884422');
  expect(page.primary).toBe('#884422');
  expect(page.appearance).toBeUndefined();
  const browser = workspaceThemePreset('aurora');
  browser.appearances.push({ target: 'panels', background: { color: '#445566' } });
  const before = JSON.stringify(browser);
  const initial = resolveAppTheme(saved, undefined, browser);
  expect(initial.appearance?.appearances[1].background).toEqual({ color: '#445566' });
  expect(JSON.stringify(browser)).toBe(before);
  expect(resolveAppTheme(saved, '#123456', browser).appearance).toEqual(browser);
  expect(resolveAppTheme({ ...saved, frameColor: '#224466' }).frame).toBe('#224466');
  expect(resolveAppTheme({ ...saved, useWebsiteColors: false }).appearance).toBeUndefined();
  expect(resolveAppTheme({ ...saved, defaultGradient: 'bad' }).appearance).toBeUndefined();
  expect(resolveAppTheme({ ...saved, appearance: workspaceThemePreset('aurora') }).appearance)
    .toEqual(workspaceThemePreset('aurora'));
});

it('shares gradient choices in the default picker and returns to a solid in one click', () => {
  function Editor() {
    const [draft, setDraft] = useState<import('../utils/SpaceManager').SpaceDraft>({
      name: 'Studio', color: 'iris', useWebsiteColors: true,
    });
    return <SpaceSettingsForm value={draft} creating={false} onCancel={jest.fn()} onSave={jest.fn()}
      onChange={patch => setDraft(current => ({ ...current, ...patch }))} />;
  }
  render(<Theme><Editor /></Theme>);
  const trigger = screen.getByRole('button', { name: 'Space default color' });
  fireEvent.click(trigger);
  expect(screen.getByText('Recommended colors')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Forest default gradient' }));
  expect(trigger).toHaveAttribute('title', 'Forest');
  expect(screen.getByLabelText('Forest default gradient')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByLabelText('Use browser theme')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByLabelText('Pine for Space default color'));
  expect(screen.getByLabelText('Pine for Space default color')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByLabelText('Blue for Space default color'));
  expect(screen.getByLabelText('Forest default gradient')).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByLabelText('Blue for Space default color')).toHaveAttribute('aria-pressed', 'true');
});

it('seeds the first Space and new drafts without changing existing Spaces or explicit opt-outs', () => {
  const defaults = {
    autoTidyTabs: true,
    useWebsiteColors: true,
    ambient: { intensity: 60, smooth: true, sidebar: true, toolbar: true, frame: true },
    appearance: { panelMode: 'match', allowPageOverrides: false },
  };
  expect(SpaceManager.getAll()[0]).toMatchObject(defaults);
  const draft = { name: 'Studio', color: 'iris' as const, ...newSpaceDefaults(workspaceThemePreset('forest')) };
  expect(draft).toMatchObject(defaults);
  const id = SpaceManager.saveDraft(undefined, { ...draft, autoTidyTabs:false, ambient: undefined, useWebsiteColors: false });
  const saved = SpaceManager.getAll().find(item => item.id === id)!;
  expect(saved.autoTidyTabs).toBe(false);
  expect(saved.ambient).toBeUndefined();
  expect(saved.useWebsiteColors).toBe(false);
  SpaceManager.set([{ id: 'old', name: 'Legacy', color: 'iris', folders: [] }]);
  const legacy = SpaceManager.getAll()[0];
  expect(legacy.ambient).toBeUndefined();
  expect(legacy.appearance).toBeUndefined();
  expect(legacy.useWebsiteColors).toBeUndefined();
});
