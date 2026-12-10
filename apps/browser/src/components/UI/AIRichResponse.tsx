import { createContext, useContext, useMemo, useRef, useState } from 'react';
import {
  createLibrary,
  defineComponent,
  createStreamingParser,
  Renderer,
  useIsStreaming,
  type Library,
} from '@openuidev/react-lang';
import {
  Globe,
  Check,
  Circle,
  Clock3,
  CircleAlert,
  ArrowUpDown,
} from 'lucide-react';
import { AIReplyChoices } from './AIReplyChoices';
import { AIRichFallback } from './AIRichFallback';
import { normalizeAIRichSource } from '../../browser/aiRichNormalize';
import {
  aiRichComponents,
  aiRichCatalog,
  aiRichStaticSource,
  aiRichValidTree,
  aiRichRecoverSource,
  aiRichURL,
} from '../../browser/aiRichCatalog';

const Stack = defineComponent({
  ...aiRichComponents.Stack,
  component: ({ props, renderNode }) => (
    <div className="ai-rich-stack">{renderNode(props.children)}</div>
  ),
});
const Text = defineComponent({
  ...aiRichComponents.Text,
  component: ({ props }) => <p className="ai-rich-text">{props.text}</p>,
});
const LinkCard = defineComponent({
  ...aiRichComponents.LinkCard,
  component: ({ props }) => {
    const streaming = useIsStreaming();
    const url = aiRichURL(props.url);
    if (!url) return null;
    return (
      <a
        className="ai-rich-link"
        href={streaming ? undefined : url}
        aria-disabled={streaming || undefined}
        tabIndex={streaming ? -1 : undefined}
        target="_blank"
        rel="noopener noreferrer"
        title={url}
      >
        <Globe size={16} aria-hidden="true" />
        <span>
          <strong>{props.title}</strong>
          {props.description && (
            <span className="ai-rich-description">{props.description}</span>
          )}
          <span className="ai-rich-host">{new URL(url).host}</span>
        </span>
      </a>
    );
  },
});
const Table = defineComponent({
  ...aiRichComponents.Table,
  component: ({ props }) => {
    const streaming = useIsStreaming();
    const [sort, setSort] = useState<{ column: number; descending: boolean }>();
    const rows = useMemo(
      () =>
        sort
          ? [...(props.rows || [])].sort(
              (a, b) =>
                (a[sort.column] || '').localeCompare(
                  b[sort.column] || '',
                  undefined,
                  { numeric: true },
                ) * (sort.descending ? -1 : 1),
            )
          : props.rows,
      [props.rows, sort],
    );
    return (
      <div
        className="ai-rich-table"
        tabIndex={0}
        role="region"
        aria-label={props.title || 'Comparison table'}
      >
        <table>
          {props.title && <caption>{props.title}</caption>}
          <thead>
            <tr>
              {props.columns?.map((column, i) => (
                <th
                  key={i}
                  scope="col"
                  aria-sort={
                    sort?.column === i
                      ? sort.descending
                        ? 'descending'
                        : 'ascending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    disabled={streaming}
                    onClick={() =>
                      setSort({
                        column: i,
                        descending: sort?.column === i && !sort.descending,
                      })
                    }
                    aria-label={`Sort by ${column}`}
                  >
                    {column}
                    <ArrowUpDown size={12} aria-hidden="true" />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows?.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  },
});
const Details = defineComponent({
  ...aiRichComponents.Details,
  component: ({ props }) => (
    <details className="ai-rich-details">
      <summary>{props.title}</summary>
      <p>{props.text}</p>
    </details>
  ),
});

const taskIcons = {
  done: Check,
  working: Clock3,
  pending: Circle,
  blocked: CircleAlert,
};
const taskLabels = {
  done: 'Done',
  working: 'In progress',
  pending: 'Pending',
  blocked: 'Blocked',
};
const Tasks = defineComponent({
  ...aiRichComponents.Tasks,
  component: ({ props }) => (
    <section
      className="ai-rich-tasks"
      aria-label={props.title || 'Task summary'}
    >
      {props.title && <h3>{props.title}</h3>}
      <ul>
        {props.items?.map(([label, status], i) => {
          const Icon = taskIcons[status];
          if (!Icon) return null;
          return (
            <li key={i} data-status={status}>
              <Icon size={15} aria-label={taskLabels[status]} />
              <span>{label}</span>
            </li>
          );
        })}
      </ul>
    </section>
  ),
});
const AnswerContext = createContext<
  ((answer: string, previous?: string) => void) | undefined
>(undefined);
const Choices = defineComponent({
  ...aiRichComponents.Choices,
  component: ({ props }) => {
    const answer = useContext(AnswerContext);
    const streaming = useIsStreaming();
    return (
      <section className="ai-rich-choices" aria-label={props.question}>
        <p>{props.question}</p>
        <AIReplyChoices
          key={JSON.stringify([props.question, props.options])}
          options={props.options || []}
          disabled={streaming || !answer}
          onChoose={(option, previous) => answer?.(option, previous)}
        />
      </section>
    );
  },
});
const library: Library = createLibrary({
  components: [Stack, Text, LinkCard, Table, Tasks, Choices, Details],
  root: 'Stack',
});

/** Only this lazy chunk imports OpenUI. No tools, mutations, remote content or HTML. */
export default function AIRichResponse({
  source,
  streaming,
  onAnswer,
}: {
  source: string;
  streaming: boolean;
  onAnswer?: (answer: string, previous?: string) => void;
}) {
  const parser = useRef<ReturnType<typeof createStreamingParser> | null>(null);
  const parsed = useMemo(() => {
    const normalized = !streaming ? normalizeAIRichSource(source) : undefined;
    const input = normalized?.source || source;
    if (!aiRichStaticSource(input))
      return {
        state: streaming ? 'pending' : 'invalid',
        response: source,
        recovered: false,
      };
    try {
      parser.current ??= createStreamingParser(
        aiRichCatalog.toJSONSchema(),
        'Stack',
      );
      const result = parser.current.set(input, !streaming);
      if (!aiRichValidTree(result, streaming)) {
        const recovered = aiRichRecoverSource(result, streaming);
        return {
          state: recovered ? 'valid' : streaming ? 'pending' : 'invalid',
          response: recovered || input,
          recovered: !streaming && !!recovered,
        };
      }
      return {
        state:
          result.root &&
          (!streaming ||
            (result.root.props.children as unknown[] | undefined)?.some(
              Boolean,
            ))
            ? 'valid'
            : streaming
              ? 'pending'
              : 'invalid',
        response: input,
        recovered: !!normalized?.partial,
      };
    } catch {
      return {
        state: streaming ? 'pending' : 'invalid',
        response: source,
        recovered: false,
      };
    }
  }, [source, streaming]);
  if (parsed.state === 'invalid') return <AIRichFallback source={source} />;
  if (parsed.state === 'pending')
    return (
      <span className="ai-rich-loading" role="status">
        Building response…
      </span>
    );
  return (
    <>
      <AnswerContext.Provider value={onAnswer}>
        <Renderer
          response={parsed.response}
          library={library}
          isStreaming={streaming}
        />
      </AnswerContext.Provider>
      {parsed.recovered && <AIRichFallback source={source} partial />}
    </>
  );
}
