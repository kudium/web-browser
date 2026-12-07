import { randomUUID } from 'crypto';

/** Bridge native Ollama NDJSON to the shared SSE reader without buffering replies. */
export function ollamaStream(
  body: ReadableStream<Uint8Array>,
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const encoder = new TextEncoder();
  let buffer = '';
  let bytes = 0;
  let ended = false;
  let callIndex = 0;
  const responseId = randomUUID();
  const event = (
    line: string,
    controller: TransformStreamDefaultController<Uint8Array>,
  ) => {
    if (!line.trim()) return;
    if (ended)
      throw new Error('Ollama returned data after completing the response.');
    const payload = JSON.parse(line);
    if (payload.error) throw new Error('Ollama reported an inference error.');
    const toolCalls = payload.message?.tool_calls?.map((call: any) => {
      const index = callIndex++;
      return {
        index,
        id: `ollama-${responseId}-${index}`,
        type: 'function',
        function: {
          name: call.function.name,
          arguments: JSON.stringify(call.function.arguments),
        },
      };
    });
    controller.enqueue(
      encoder.encode(
        `data: ${JSON.stringify({
          choices: [
            {
              index: 0,
              delta: {
                role: 'assistant',
                content: payload.message?.content || '',
                ...(payload.message?.thinking
                  ? { reasoning_content: payload.message.thinking }
                  : {}),
                ...(toolCalls?.length ? { tool_calls: toolCalls } : {}),
              },
              finish_reason: payload.done
                ? callIndex
                  ? 'tool_calls'
                  : payload.done_reason || 'stop'
                : null,
            },
          ],
          ...(payload.done
            ? {
                usage: {
                  prompt_tokens: payload.prompt_eval_count || 0,
                  completion_tokens: payload.eval_count || 0,
                },
              }
            : {}),
        })}\n\n`,
      ),
    );
    if (payload.done) {
      ended = true;
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
    }
  };
  return body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > 8 * 1024 * 1024)
          throw new Error('Ollama response exceeds the allowed size.');
        buffer += decoder.decode(chunk, { stream: true });
        let newline;
        while ((newline = buffer.indexOf('\n')) !== -1) {
          event(buffer.slice(0, newline), controller);
          buffer = buffer.slice(newline + 1);
        }
      },
      flush(controller) {
        buffer += decoder.decode();
        if (buffer.trim()) event(buffer, controller);
        if (!ended)
          throw new Error(
            'Ollama stream ended before completing the response.',
          );
      },
    }),
  );
}
