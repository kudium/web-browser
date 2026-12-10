import {
  createLibrary,
  defineComponent,
  tokenize,
  type ParseResult,
  type ElementNode,
} from '@openuidev/lang-core';
import { z } from 'zod/v4';

export const AI_RICH_SOURCE_LIMIT = 16000;
export const aiRichURL = (value: string) => {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
};
const title = z.string().min(1).max(160);
const Text = defineComponent({
  name: 'Text',
  description: 'Plain response text',
  component: null,
  props: z.object({ text: z.string().min(1).max(2000).refine(value => !!value.trim()) }),
});
const LinkCard = defineComponent({
  name: 'LinkCard',
  description: 'A website link, opened only by the user in their current group',
  component: null,
  props: z.object({
    title,
    url: z
      .string()
      .max(2048)
      .refine((value) => !!aiRichURL(value)),
    description: z.string().max(400).optional(),
  }),
});
const Table = defineComponent({
  name: 'Table',
  description: 'Small comparison table, with plain-text cells',
  component: null,
  props: z.object({
    columns: z.array(title).min(1).max(8),
    rows: z.array(z.array(z.string().max(400)).max(8)).max(40),
    title: title.optional(),
  }),
});
const Tasks = defineComponent({
  name: 'Tasks',
  description:
    'Observed tasks as [title, done|working|pending|blocked] pairs. Not saved todos or live execution status.',
  component: null,
  props: z.object({
    items: z
      .array(
        z.tuple([
          z.string().max(400),
          z.enum(['done', 'working', 'pending', 'blocked']),
        ]),
      )
      .max(12),
    title: title.optional(),
  }),
});
const Choices = defineComponent({
  name: 'Choices',
  description:
    'A follow-up question with selectable answers. Selection fills the composer; the user sends it.',
  component: null,
  props: z.object({
    question: z.string().min(1).max(400),
    options: z.array(z.string().min(1).max(160)).min(2).max(5),
  }),
});
const Details = defineComponent({
  name: 'Details',
  description: 'Expandable supporting explanation, initially collapsed',
  component: null,
  props: z.object({ title, text: z.string().max(2000) }),
});
const Stack = defineComponent({
  name: 'Stack',
  description: 'Response blocks in a compact vertical layout',
  component: null,
  props: z.object({
    children: z
      .array(
        z.union([
          Text.ref,
          LinkCard.ref,
          Table.ref,
          Tasks.ref,
          Choices.ref,
          Details.ref,
        ]),
      )
      .max(12),
  }),
});

export const aiRichComponents = {
  Stack,
  Text,
  LinkCard,
  Table,
  Tasks,
  Choices,
  Details,
};
export const aiRichCatalog = createLibrary({
  components: Object.values(aiRichComponents),
  root: 'Stack',
});
let instructions: string | undefined;
/** Full language instructions are requested on demand, not sent with every chat. */
export function aiRichInstructions() {
  if (instructions) return instructions;
  const signatures = Object.values(aiRichCatalog.toSpec().components)
    .map(({ signature, description }) => `${signature}: ${description}`)
    .join('\n');
  instructions = `Answer concisely in Markdown. When a card, comparison or question helps, include a fenced \`\`\`openui-lang block plus a short Markdown summary. Ordinary replies and code stay Markdown. Do not explain this format to the user.
To display rich UI in this chat, write the fenced block directly in your assistant response. Kudium renders it automatically. Do not use browser tools to type, install or display the chat response on a website. Use only the signatures below, never guessed components or properties. If you cannot produce the supported format, give the actual information in Markdown instead of claiming an invisible UI was displayed.

Component Signatures (positional arguments, optional trailing arguments may be omitted):
${signatures}

Language: root = Stack([Component(...), Component(...)])
Use only static calls to listed components, arrays and JSON double-quoted strings. Include every displayed component inside root. Each fence is complete and independent. No scripts, HTML, objects, expressions, functions, state, Query, Mutation or tool calls. LinkCard URLs must be HTTP(S).
Table: each row has exactly as many quoted string cells as columns. Maximum 8 columns, 40 rows.
Tasks: items are pairs ["task title", "status"], where status is exactly "done", "working", "pending" or "blocked". Include only observed tasks and statuses, never invent them.
Choices: one concise question with 2–5 short answers, not instructions to type or click elsewhere. Clicking fills the composer; the user edits and sends. For required answers that must pause ongoing work, use request_user_feedback with suggestions instead. Do not duplicate the question in both flows.
Use rich UI only when it adds an interaction: sortable comparisons, selectable replies, links or expandable Details. Plain prose and ordinary tables can stay Markdown. Do not repeat the same data as Markdown, rich UI or suggestion metadata. Summaries give conclusions, never describe component names or implementation.
Use only supplied or observed facts. No invented features, costs or statuses. Maximum 3 fences, 12 children per Stack, 12 task items. No nested Stack. Details holds supporting prose that the user can expand.

Complete example:
\`\`\`openui-lang
root = Stack([Table(["Model", "Location", "Cost"], [["Local Qwen", "Local", "No provider fee"], ["Cloud model", "Hosted", "Metered"]], "Models"), Details("Inference location", "Local runs on this Mac; hosted runs on a provider."), Choices("Which model should we use?", ["Local Qwen", "Cloud model"])])
\`\`\`
Another example:
\`\`\`openui-lang
root = Stack([LinkCard("Project docs", "https://example.com/docs", "API reference"), Tasks([["Inspect project", "done"], ["Run tests", "pending"]], "Next steps")])
\`\`\``;
  return instructions;
}

/** Reject active language features before the renderer sees any source. */
function staticSource(source: string, allowUnbalanced: boolean) {
  if (!source.trim() || source.length > AI_RICH_SOURCE_LIMIT) return false;
  try {
    const tokens = tokenize(source);
    if (tokens.length > 6000) return false;
    let depth = 0;
    for (const token of tokens) {
      // OpenUI's stable token discriminants: only literal values, references,
      // component calls and arrays. No objects, operators, state or functions.
      if (![0, 1, 2, 3, 4, 7, 9, 10, 11, 12, 13, 14, 16, 17].includes(token.t))
        return false;
      if (token.t === 17 && !Object.hasOwn(aiRichComponents, String(token.v)))
        return false;
      if (
        token.t === 16 &&
        (!/^[a-z][a-z0-9_]{0,63}$/.test(String(token.v)) ||
          ['constructor', 'prototype', '__proto__'].includes(String(token.v)))
      )
        return false;
      if ([1, 3].includes(token.t) && ++depth > 10) return false;
      if ([2, 4].includes(token.t) && --depth < 0 && !allowUnbalanced) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export const aiRichStaticSource = (source: string) => staticSource(source, false);
/** Formatting may fix delimiters, including one stray trailing brace. Object
 * openers, active features and unknown components remain disallowed. The raw
 * source never reaches the renderer without the full validation gate.
 */
export const aiRichRepairableSource = (source: string) =>
  staticSource(source.replace(/}\s*$/, ''), true);

export function aiRichValidTree(result: ParseResult, streaming: boolean) {
  if (
    result.rootExpression ||
    result.queryStatements.length ||
    result.mutationStatements.length ||
    Object.keys(result.stateDeclarations).length
  )
    return false;
  if (result.meta.statementCount > 64 || result.meta.errors.length)
    return false;
  if (
    !streaming &&
    (result.meta.incomplete || result.meta.unresolved.length || !result.root)
  )
    return false;
  if (result.root && result.root.typeName !== 'Stack') return false;
  let count = 0;
  const visit = (node: ElementNode, depth: number): boolean => {
    if (++count > 32 || depth > 2 || node.hasDynamicProps) return false;
    const component =
      aiRichComponents[node.typeName as keyof typeof aiRichComponents];
    if (!component) return false;
    // Missing children may wait for another statement, but present leaf props
    // must already have safe renderer types, even while their source is partial.
    if (node.typeName === 'Stack') {
      const children = node.props.children;
      return (
        Array.isArray(children) &&
        (streaming || children.length > 0) &&
        children.length <= 12 &&
        children.every((child) =>
          child ? visit(child as ElementNode, depth + 1) : streaming,
        )
      );
    }
    if (!component.props.safeParse(node.props).success) return false;
    if (node.typeName === 'Table') {
      const { columns, rows } = node.props as {
        columns: string[];
        rows: string[][];
      };
      if (rows.some((row) => row.length !== columns.length)) return false;
    }
    return true;
  };
  return !result.root || visit(result.root, 0);
}

/** Preserve valid static blocks when a model supplies a malformed sibling.
 * Active language never reaches this path. No repair request or inferred data.
 */
export function aiRichRecoverSource(result: ParseResult, streaming = false) {
  if (
    result.rootExpression ||
    result.queryStatements.length ||
    result.mutationStatements.length ||
    Object.keys(result.stateDeclarations).length ||
    (!streaming && result.meta.incomplete) ||
    result.meta.statementCount > 64
  )
    return undefined;
  if (result.root?.typeName !== 'Stack') return undefined;
  const children = result.root.props.children;
  if (!Array.isArray(children) || children.length > 12) return undefined;
  const calls: string[] = [];
  for (const child of children) {
    if (!child || child.typeName === 'Stack') continue;
    const isolated: ParseResult = {
      ...result,
      root: { ...result.root, props: { children: [child] } },
      meta: { ...result.meta, errors: [], unresolved: [], incomplete: false },
    };
    if (!aiRichValidTree(isolated, false)) continue;
    const component =
      aiRichComponents[child.typeName as keyof typeof aiRichComponents];
    const keys = Object.keys(component.props.shape);
    const args = keys.map((key) => child.props[key]);
    while (args.length && args[args.length - 1] === undefined) args.pop();
    calls.push(
      `${child.typeName}(${args.map((value) => JSON.stringify(value)).join(', ')})`,
    );
  }
  return calls.length ? `root = Stack([${calls.join(', ')}])` : undefined;
}
