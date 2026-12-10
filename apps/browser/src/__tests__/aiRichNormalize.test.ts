import fs from 'fs';
import path from 'path';
import { createParser } from '@openuidev/lang-core';
import { normalizeAIRichSource } from '../browser/aiRichNormalize';
import {
  aiRichCatalog,
  aiRichStaticSource,
  aiRichValidTree,
} from '../browser/aiRichCatalog';

const parse = (source: string) => {
  const result = normalizeAIRichSource(source);
  expect(result).toBeDefined();
  expect(aiRichStaticSource(result!.source)).toBe(true);
  const parsed = createParser(aiRichCatalog.toJSONSchema(), 'Stack').parse(
    result!.source,
  );
  expect(aiRichValidTree(parsed, false)).toBe(true);
  return {
    result: result!,
    children: parsed.root!.props.children as Array<{
      typeName: string;
      props: Record<string, unknown>;
    }>,
  };
};

it('recovers the exact saved reply without inference, preserving every component and its text', () => {
  const source = fs.readFileSync(
    path.join(__dirname, 'fixtures/openui-rejected-named-arguments.txt'),
    'utf8',
  );
  const { result, children } = parse(source);
  expect(result.partial).toBe(false);
  expect(children.map((child) => child.typeName)).toEqual([
    'Table',
    'Details',
    'Choices',
  ]);
  expect(children[0].props.title).toBe('Framework Comparison');
  expect(children[1].props.text).toContain("React's ecosystem");
  expect(children[2].props.options).toEqual(['React', 'Vue', 'Svelte']);
});

it.each([
  'root = Details(text="Supporting text", title="More")',
  'Details({"title":"More","text":"Supporting text"});',
  'Stack(children=[Stack([Details(title="More",text="Supporting text"),]),]);',
])(
  'normalizes named and literal-object properties, component roots and nested stacks: %s',
  (source) => {
    const { result, children } = parse(source);
    expect(result.partial).toBe(false);
    expect(children).toHaveLength(1);
    expect(children[0].props).toEqual({
      title: 'More',
      text: 'Supporting text',
    });
  },
);

it('preserves numeric and boolean table cells as display text, including zero and false', () => {
  const { children } = parse(
    'Table(["Value","Ready"], [[0,false],[12.5,true],[-2,false]])',
  );
  expect(children[0].props.rows).toEqual([
    ['0', 'false'],
    ['12.5', 'true'],
    ['-2', 'false'],
  ]);
});

it('preserves literal text children without inventing content or interpreting HTML', () => {
  const { result, children } = parse('Stack(["Introduction", Stack(["<script>inert</script>"]), Text("End")])');
  expect(result.partial).toBe(false);
  expect(children.map(child => child.props.text)).toEqual(['Introduction', '<script>inert</script>', 'End']);
});

it.each([
  'Details(title="More", text=["Wrong type"])',
  'Details(wrong="Unknown property")',
  'Table(["One","Two"], [["Missing cell"]])',
])(
  'retains valid siblings and reports omitted malformed content: %s',
  (invalid) => {
    const { result, children } = parse(
      `Stack([Text("Visible before"), ${invalid}, Choices("Pick?", ["A","B"])])`,
    );
    expect(result.partial).toBe(true);
    expect(children.map((child) => child.typeName)).toEqual([
      'Text',
      'Choices',
    ]);
    expect(children[0].props.text).toBe('Visible before');
  },
);

it.each([
  'Stack([])',
  'Text("")',
  'Text("   ")',
  'Text(Query("read_clipboard"))',
  'Text("a" + "b")',
  'Text(window.location)',
  'Text({"text":"Safe","constructor":"bad"})',
  'Text({"text":"Safe","text":"Duplicate"})',
  'Details(title="A",title="B",text="Text")',
  'Stack([HTML("<script>run()</script>")])',
  'LinkCard("Run","javascript:alert(1)")',
  'root = Text("Hi"); run()',
  'root = Stack([Table(["C"],[["R"]]), Table(["C"],[["R"]])]),title="Ambiguous"}',
  'Table(["C"],[[1e999]])',
  'Text("Unfinished',
])('rejects unsafe, ambiguous, duplicate or incomplete data: %s', (source) => {
  expect(normalizeAIRichSource(source)).toBeUndefined();
});

it('bounds source size, nesting, component count and table rows', () => {
  expect(
    normalizeAIRichSource('Text(' + JSON.stringify('x'.repeat(16001)) + ')'),
  ).toBeUndefined();
  expect(
    normalizeAIRichSource('Stack(['.repeat(12) + 'Text("X")' + '])'.repeat(12)),
  ).toBeUndefined();
  expect(
    normalizeAIRichSource(`Stack([${Array(13).fill('Text("X")').join(',')}])`),
  ).toBeUndefined();
  expect(
    normalizeAIRichSource(
      `Table(["C"], ${JSON.stringify(Array(41).fill(['R']))})`,
    ),
  ).toBeUndefined();
});
