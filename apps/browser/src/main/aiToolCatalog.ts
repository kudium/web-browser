import { aiProviderTools } from '../browser/aiToolSchemas';
import { AI_TASK_MEMORY_TOOL } from '../browser/aiTaskMemory';
import { AI_TOOL_GUIDES } from '../browser/aiToolGuides';
import { aiRichInstructions } from '../browser/aiRichCatalog';

import {
  families,
  hints,
  familyLabels,
  intentBundles,
  hookRuntimeGuide,
  hookAuthoringGuide,
} from '../browser/aiToolCapabilities';

const words = (text: string) =>
  text
    .toLowerCase()
    .match(/[a-z0-9_]+/g)
    ?.filter(
      (word) =>
        ![
          'a',
          'the',
          'to',
          'for',
          'with',
          'this',
          'page',
          'can',
          'you',
          'i',
          'of',
        ].includes(word),
    ) || [];

/** A provider-neutral alternative to provider-specific deferred tool schemas. */
export class AIToolCatalog {
  private all = aiProviderTools();
  private registered = new Set<string>(
    this.all.map((tool) => tool.function.name),
  );
  private schemas?: Array<{
    type: string;
    function: { name: string; description: string; parameters: any };
  }>;
  private directory = this.discoveryTool();
  private searchIndex = this.all.map((tool) => {
    const name = tool.function.name;
    const related = Object.entries(families).filter(([, names]) =>
      (names as readonly string[]).includes(name),
    );
    return {
      name,
      terms: new Set(
        words(`${name.replace(/_/g, ' ')} ${tool.function.description}`),
      ),
      keywords: new Set(
        words(related.map(([family]) => hints[family]).join(' ')),
      ),
    };
  });
  private searchCalls = 0;
  private searchMisses = 0;
  private schemaCharacters = 0;

  diagnostics() {
    return {
      toolDiscoveryCalls: this.searchCalls,
      toolDiscoveryMisses: this.searchMisses,
      toolSchemaCharacters: this.schemaCharacters,
    };
  }

  recordRequest(tools = this.tools()) {
    this.schemaCharacters += JSON.stringify(tools).length;
  }

  private loaded = new Set<string>(
    this.all
      .filter(
        (tool) =>
          !Object.values(families).some((names) =>
            (names as readonly string[]).includes(tool.function.name),
          ),
      )
      .map((tool) => tool.function.name),
  );

  constructor(messages: any[] = [], excluded: readonly string[] = []) {
    if (excluded.length) {
      this.all = this.all.filter(tool => !excluded.includes(tool.function.name));
      this.registered = new Set(this.all.map(tool => tool.function.name));
      this.searchIndex = this.searchIndex.filter(tool => this.registered.has(tool.name));
      this.loaded = new Set([...this.loaded].filter(name => this.registered.has(name)));
      this.directory = this.discoveryTool();
    }
    // Restore discovery and previously used definitions after pause/restart.
    messages.forEach((message) =>
      message.tool_calls?.forEach((call: any) => {
        if (call.function?.name === 'discover_tools') {
          try {
            this.discover(JSON.parse(call.function.arguments));
          } catch {
            /* Invalid calls remain recoverable tool errors. */
          }
        } else if (
          this.all.some((tool) => tool.function.name === call.function?.name)
        ) {
          this.add([call.function.name]);
        }
      }),
    );
  }

  tools() {
    return (this.schemas ??= [
      this.directory,
      AI_TASK_MEMORY_TOOL,
      ...this.all.filter((tool) => this.loaded.has(tool.function.name)),
    ]);
  }

  private add(names: readonly string[]) {
    names.forEach((name) => {
      if (this.registered.has(name) && !this.loaded.has(name)) {
        this.loaded.add(name);
        this.schemas = undefined;
      }
    });
  }

  preloadIntent(prompt: string) {
    const names = intentBundles
      .filter((bundle) => bundle.pattern.test(prompt))
      .flatMap((bundle) => bundle.tools)
      .filter((name) => this.all.some((tool) => tool.function.name === name));
    this.add(names);
    return [...new Set(names)];
  }

  private guidanceEntries() {
    const guides = Object.entries(families)
      .filter(
        ([family, names]) =>
          AI_TOOL_GUIDES[family] &&
          (names as readonly string[]).some((name) => this.loaded.has(name)),
      )
      .map(([id]) => ({ id, text: AI_TOOL_GUIDES[id] }));
    if (this.loaded.has('read_chat_ui'))
      guides.push({ id: 'chat_ui', text: aiRichInstructions() });
    if (
      (families.site_customization as readonly string[]).some((name) =>
        this.loaded.has(name),
      )
    )
      guides.push({
        id: 'hook_runtime',
        text: `${hookAuthoringGuide}\n\n${hookRuntimeGuide}`,
      });
    return guides;
  }

  guidance() {
    return this.guidanceEntries()
      .map((guide) => guide.text)
      .join('\n\n');
  }

  /** Request-only trusted guides form a stable prefix; canonical history stays intact. */
  withGuidance(messages: any[]) {
    const clean = messages.filter((message) => !message.kudiumToolGuide);
    const index = clean[0]?.role === 'system' ? 1 : 0;
    return [
      ...clean.slice(0, index),
      ...this.guidanceEntries().map((guide) => ({
        role: 'system',
        content: guide.text,
        kudiumToolGuide: guide.id,
      })),
      ...clean.slice(index),
    ];
  }

  private discoveryTool() {
    // The directory uses the same registry as executable provider schemas.
    const availableFamilies = Object.keys(families).filter(family => families[family as keyof typeof families].some(name => this.registered.has(name)));
    const directory = availableFamilies
      .map(
        (family) =>
          `${family}: ${familyLabels[family as keyof typeof families]}`,
      )
      .join('; ');
    return {
      type: 'function',
      function: {
        name: 'discover_tools',
        description: `Capability directory: ${directory}. Other registered tools are already available. Load a family, search by short intent, or use an exact tool name. Search before claiming a capability is unavailable; loaded tools are not the complete toolset. Loading grants no access or approval.`,
        parameters: {
          type: 'object',
          properties: {
            family: { type: 'string', enum: availableFamilies },
            query: { type: 'string', minLength: 1, maxLength: 240 },
          },
          required: [] as string[],
          additionalProperties: false,
        },
      },
    };
  }

  discover(args: { family?: unknown; query?: unknown }) {
    if (args.family !== undefined) return this.load(args.family);
    if (
      typeof args.query !== 'string' ||
      !args.query.trim() ||
      args.query.length > 240
    )
      throw new Error(
        'Supply a supported family or a short intent query (1–240 characters).',
      );
    this.searchCalls += 1;
    const query = words(args.query);
    const ranked = this.searchIndex
      .map(({ name, terms, keywords }) => ({
        name,
        score:
          (args.query === name ? 100 : 0) +
          query.reduce(
            (sum, word) =>
              sum +
              (name.includes(word) ? 4 : terms.has(word) ? 2 : 0) +
              (keywords.has(word) ? 1 : 0),
            0,
          ),
      }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score);
    const exact = this.all.find((tool) => tool.function.name === args.query);
    const bundled = intentBundles
      .filter((bundle) => bundle.pattern.test(String(args.query)))
      .flatMap((bundle) => bundle.tools)
      .filter((name) => this.registered.has(name));
    const names = exact
      ? [exact.function.name]
      : bundled.length
        ? [...new Set(bundled)].slice(0, 8)
        : ranked
            .filter(({ score }) => score >= (ranked[0]?.score || 0) * 0.7)
            .slice(0, 3)
            .map(({ name }) => name);
    if (
      names.includes('configure_site_hooks') &&
      !names.includes('read_site_hooks')
    )
      names.unshift('read_site_hooks');
    this.add(names);
    if (!names.length) this.searchMisses += 1;
    return {
      loaded: names,
      ...(this.guidance() ? { workflowGuide: this.guidance() } : {}),
      ...(names.some((name) =>
        ['hook_session','configure_site_hooks', 'save_global_hook', 'test_hook'].includes(
          name,
        ),
      )
        ? { runtimeGuide: hookRuntimeGuide }
        : {}),
      instruction: names.length
        ? 'These tools are now callable. Existing access scope and review rules still apply. Load a named family if more related tools are needed.'
        : 'No matching tools found. Try another query or a named family before concluding the operation is unsupported.',
    };
  }

  has(name: string) {
    return (
      name === 'discover_tools' ||
      name === 'update_task_memory' ||
      this.loaded.has(name)
    );
  }

  load(family: unknown) {
    if (
      typeof family !== 'string' ||
      !Object.prototype.hasOwnProperty.call(families, family)
    )
      throw new Error('Choose a supported tool family.');
    const names = families[family as keyof typeof families].filter((name) =>
      this.registered.has(name),
    );
    this.add(names);
    return {
      family,
      loaded: names,
      ...(this.guidance() ? { workflowGuide: this.guidance() } : {}),
      ...(family === 'site_customization'
        ? { runtimeGuide: hookRuntimeGuide }
        : {}),
      instruction:
        'These tools are now callable. Existing access scope and review rules still apply.',
    };
  }
}
