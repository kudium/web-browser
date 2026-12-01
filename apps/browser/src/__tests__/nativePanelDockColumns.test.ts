import fs from 'fs';
import path from 'path';
import vm from 'vm';
import ts from 'typescript';
import { nativeSidebarPage } from '../utils/hooks/useSidebarPages';

test('native undock frees only its column, redock restores it, and closing a floating panel does not reopen it', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../components/View/Main/Main.tsx'),
    'utf8',
  );
  const tree = ts.createSourceFile(
    'Main.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let body: ts.Node | undefined;
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      node.expression.getText(tree) === 'useEffect' &&
      ts.isArrowFunction(node.arguments[0]) &&
      node.arguments[0].body
        .getText(tree)
        .includes(
          'const next = new Map<string, { page: SidebarPage; floating: boolean }>',
        )
    )
      body = node.arguments[0].body;
    ts.forEachChild(node, visit);
  };
  visit(tree);
  expect(body).toBeDefined();
  const first = { id: 'hook-one' },
    second = { id: 'hook-two' },
    a = nativeSidebarPage(first),
    b = nativeSidebarPage(second);
  const columns = new Set([a, b]);
  const context = vm.createContext({
    nativeSidebarPage,
    sidebarPanels: { panels: [first, second], openedPanels: [first, second] },
    previouslyOpenNativePanels: { current: new Map() },
    rightPages: {
      closePage: jest.fn((page) => columns.delete(page)),
      openPage: jest.fn((page) => columns.add(page)),
    },
  });
  vm.runInContext(
    ts.transpileModule(`const sync = () => ${body!.getText(tree)};`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText,
    context,
  );
  const sync = () => vm.runInContext('sync()', context);
  sync();
  context.sidebarPanels.openedPanels = [{ ...first, floating: true }, second];
  sync();
  expect([...columns]).toEqual([b]);
  sync();
  expect([...columns]).toEqual([b]);
  context.sidebarPanels.openedPanels = [first, second];
  sync();
  expect([...columns]).toEqual([b, a]);
  context.sidebarPanels.openedPanels = [{ ...first, floating: true }, second];
  sync();
  context.sidebarPanels.openedPanels = [second];
  sync();
  expect([...columns]).toEqual([b]);
});
