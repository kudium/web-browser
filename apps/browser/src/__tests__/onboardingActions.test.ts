import fs from 'fs';
import path from 'path';
import vm from 'vm';
import ts from 'typescript';
import { defaultPreferences } from '../browser/preferences';
import {
  shouldShowOnboarding,
  type OnboardingAction,
} from '../browser/onboarding';

const tree = ts.createSourceFile(
  'Main.tsx',
  fs.readFileSync(
    path.join(__dirname, '../components/View/Main/Main.tsx'),
    'utf8',
  ),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
function load(name: string, context: vm.Context) {
  let declaration: ts.VariableDeclaration | undefined;
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === name)
      declaration = node;
    ts.forEachChild(node, visit);
  }
  visit(tree);
  if (!declaration) throw new Error(`Missing ${name}`);
  return vm.runInContext(
    ts.transpileModule(`const ${declaration.getText(tree)}; ${name};`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText,
    context,
  );
}
it('offers the tour once in regular first-launch windows, never automatically in private windows', () => {
  expect(shouldShowOnboarding(defaultPreferences)).toBe(true);
  expect(shouldShowOnboarding(defaultPreferences, true)).toBe(false);
  expect(
    shouldShowOnboarding({ ...defaultPreferences, setupCompleted: true }),
  ).toBe(false);
});
it.each<[OnboardingAction, string]>([
  ['group', 'new-group'],
  ['collection', 'folder'],
  ['note', 'new-note'],
  ['todo', 'new-todo'],
  ['chat', 'new-chat'],
])('reuses the existing workspace action for %s', async (feature, choice) => {
  const apply = jest.fn();
  const activate = jest.fn();
  const action = load(
    'tryOnboardingFeature',
    vm.createContext({
      active: { id: 'work' },
      activateSidebarPage: activate,
      applySpaceMenuChoice: apply,
    }),
  );
  await action(feature);
  expect(activate).toHaveBeenCalledWith('work');
  expect(apply).toHaveBeenCalledWith(choice);
});
it('opens the existing focus picker after revealing the space', async () => {
  const reveal = jest.fn(),
    compact = jest.fn(),
    activate = jest.fn(),
    picker = jest.fn();
  await load(
    'tryOnboardingFeature',
    vm.createContext({
      active: { id: 'work' },
      setSidebarHidden: reveal,
      setCompact: compact,
      activateSidebarPage: activate,
      setScopePickerOpen: picker,
    }),
  )('focus');
  expect(reveal).toHaveBeenCalledWith(false);
  expect(compact).toHaveBeenCalledWith(false);
  expect(activate).toHaveBeenCalledWith('work');
  expect(picker).toHaveBeenCalledWith(true);
});
it.each<[OnboardingAction, string]>([
  ['external', 'ai'],
  ['panels', 'hooks'],
])(
  'opens %s preferences without changing permissions',
  async (feature, section) => {
    const preferences = jest.fn();
    await load(
      'tryOnboardingFeature',
      vm.createContext({ browser: { preferences } }),
    )(feature);
    expect(preferences.mock.calls).toEqual([['open', { section }]]);
  },
);
it.each<[OnboardingAction, string]>([
  ['terminal', 'developer'],
  ['email', 'email'],
])(
  'reuses the existing %s panel without starting commands or sign-in',
  async (feature, page) => {
    const mount = jest.fn(),
      select = jest.fn();
    await load(
      'tryOnboardingFeature',
      vm.createContext({ setAIMounted: mount, setAIPane: select }),
    )(feature);
    expect(mount).toHaveBeenCalledWith(true);
    expect(select).toHaveBeenCalledWith(page);
  },
);
it('coalesces completion and closes only after the saved marker succeeds', async () => {
  let resolve!: () => void;
  const preferences = jest.fn(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  const close = jest.fn(),
    completed = { current: false };
  const complete = load(
    'completeOnboarding',
    vm.createContext({
      onboardingCompletion: { current: undefined },
      onboardingCompleted: completed,
      windowWorkspace: { state: () => ({ private: false }) },
      browser: { preferences },
      setOnboardingOpen: close,
    }),
  );
  const first = complete();
  expect(complete()).toBe(first);
  expect(close).not.toHaveBeenCalled();
  resolve();
  await first;
  expect(completed.current).toBe(true);
  expect(close).toHaveBeenCalledWith(false);
  await complete();
  expect(preferences).toHaveBeenCalledTimes(1);
});
it('keeps the first-launch tour open and allows retry after a failed save', async () => {
  const preferences = jest
      .fn()
      .mockRejectedValueOnce(new Error('Disk full'))
      .mockResolvedValue(undefined),
    close = jest.fn();
  const complete = load(
    'completeOnboarding',
    vm.createContext({
      onboardingCompletion: { current: undefined },
      onboardingCompleted: { current: false },
      windowWorkspace: { state: () => ({ private: false }) },
      browser: { preferences },
      setOnboardingOpen: close,
    }),
  );
  await expect(complete()).rejects.toThrow('Disk full');
  expect(close).not.toHaveBeenCalled();
  await complete();
  expect(close).toHaveBeenCalledWith(false);
  expect(preferences).toHaveBeenCalledTimes(2);
});
it.each([true, false])(
  'does not persist when replaying a completed tour or in private mode (%s)',
  async (privateMode) => {
    const preferences = jest.fn(),
      close = jest.fn();
    await load(
      'completeOnboarding',
      vm.createContext({
        onboardingCompletion: { current: undefined },
        onboardingCompleted: { current: !privateMode },
        windowWorkspace: { state: () => ({ private: privateMode }) },
        browser: { preferences },
        setOnboardingOpen: close,
      }),
    )();
    expect(preferences).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(false);
  },
);
