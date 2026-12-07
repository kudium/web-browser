/** @jest-environment node */
import { fetchOllamaThinking } from '../main/aiOllamaThinking';
import { ollamaStream } from '../main/aiOllamaStream';
import { readAIProviderStream } from '../main/aiProviderStream';

const endpoint = 'http://localhost:11434/v1/chat/completions';
const encoder = new TextEncoder();

it('delivers text before inference finishes while retaining private thinking, tools and usage', async () => {
  let source!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      source = controller;
    },
  });
  const fetcher = jest
    .spyOn(global, 'fetch')
    .mockResolvedValue(new Response(body));
  const abort = new AbortController();
  try {
    const response = await fetchOllamaThinking(endpoint, {
      method: 'POST',
      signal: abort.signal,
      body: JSON.stringify({
        model: 'qwen',
        messages: [],
        think: false,
        stream: true,
        kudium_context_window: 8192,
      }),
    });
    expect(JSON.parse(fetcher.mock.calls[0][1]!.body as string)).toMatchObject({
      stream: true,
      think: false,
      options: { num_ctx: 8192 },
    });
    expect(fetcher.mock.calls[0][1]!.signal).toBe(abort.signal);
    let visible!: () => void;
    const firstText = new Promise<void>((resolve) => {
      visible = resolve;
    });
    const onText = jest.fn((_text: string) => visible());
    const completed = readAIProviderStream(
      endpoint,
      response!,
      abort.signal,
      onText,
    );
    source.enqueue(
      encoder.encode(
        JSON.stringify({
          message: { thinking: 'private reasoning', content: 'Hello' },
        }) + '\n',
      ),
    );
    await firstText;
    expect(onText).toHaveBeenCalledWith('Hello');
    const tail = encoder.encode(
      [
        JSON.stringify({ message: { content: '世界' } }),
        JSON.stringify({
          message: {
            tool_calls: [
              { function: { name: 'read_page', arguments: { tabId: 'one' } } },
            ],
          },
        }),
        JSON.stringify({
          message: {
            tool_calls: [{ function: { name: 'list_tabs', arguments: {} } }],
          },
        }),
        JSON.stringify({
          done: true,
          done_reason: 'stop',
          prompt_eval_count: 22,
          eval_count: 8,
        }),
      ].join('\n'),
    );
    for (const byte of tail) source.enqueue(new Uint8Array([byte]));
    source.close();
    const payload = await completed;
    expect(payload.choices[0].message.content).toBe('Hello世界');
    expect(payload.choices[0].message.reasoning_content).toBe(
      'private reasoning',
    );
    expect(
      payload.choices[0].message.tool_calls.map((call: any) => call.function),
    ).toEqual([
      { name: 'read_page', arguments: '{"tabId":"one"}' },
      { name: 'list_tabs', arguments: '{}' },
    ]);
    expect(payload.usage).toEqual({ prompt_tokens: 22, completion_tokens: 8 });
    expect(
      onText.mock.calls.every(([text]) => !text.includes('private reasoning')),
    ).toBe(true);
  } finally {
    fetcher.mockRestore();
  }
});

it('propagates stopping the shared reader to the native stream', async () => {
  const cancelled = jest.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode('{"message":{"content":"Hi"}}\n'));
    },
    cancel: cancelled,
  });
  const abort = new AbortController();
  let seen!: () => void;
  const firstText = new Promise<void>((resolve) => {
    seen = resolve;
  });
  const pending = readAIProviderStream(
    endpoint,
    new Response(ollamaStream(body)),
    abort.signal,
    () => seen(),
  );
  await firstText;
  const rejected = expect(pending).rejects.toThrow('Stopped');
  abort.abort(new Error('Stopped'));
  await rejected;
  expect(cancelled).toHaveBeenCalled();
});

it.each([
  '{"message":{"content":"incomplete"}}\n',
  '{"error":"private backend diagnostic"}\n',
  'malformed\n',
])(
  'rejects incomplete or failed native responses without completing a tool turn: %s',
  async (line) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(line));
        controller.close();
      },
    });
    await expect(new Response(ollamaStream(body)).text()).rejects.toThrow();
  },
);

it('bounds incoming bytes before decoding an oversized response', async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(8 * 1024 * 1024 + 1));
      controller.close();
    },
  });
  await expect(new Response(ollamaStream(body)).text()).rejects.toThrow(
    'allowed size',
  );
});
