# Feature AI text requests

Main-process features can ask the currently configured AI for text through
`requestAIText` in `src/main/aiTextRequests.ts`. Developer Git commit-message
generation is the first caller. The service shares the existing provider
adapters, encrypted credential configuration, retries and redirect protections.
It does not create a conversation, change the selected chat, or expose tools.

```ts
const text = await requestAIText(workspaceWebContents, {
  system: FEATURE_INSTRUCTION, // owned by the main-process feature
  input: validatedFeatureData,
  signal: abortController.signal,
});
```

`registerAITextRequests` binds each workspace to a getter for its current
endpoint, model and key. The AI registrar owns this registration and disposes
it with the workspace. Features do not read credential files or copy keys into
the renderer. Each call snapshots the selected configuration; a result is
rejected if that configuration changes before completion. Two feature requests
may run concurrently per workspace. Closing the workspace aborts owned work.

There is deliberately no generic renderer IPC accepting a system prompt,
endpoint or key. Each feature supplies its own typed, trusted IPC route and
reuses its existing resource authorization. It owns scope checks before and
after asynchronous preparation, cancellation when its resource changes, and
validation of the returned text. Model output remains untrusted text.

Requests have a 60-second provider budget, a 192 KiB input ceiling, a 16,000
character system-instruction ceiling, a 128 KiB JSON/stream response ceiling,
and a 10,000-byte text limit. Responses containing tool calls are rejected;
no tool executor is attached. These limits do not include the feature's own
data-preparation time. Future features should bound that work independently.

For commit generation, clicking **Generate message** sends bounded staged
patches and repository commit guidance to the selected provider. It only
prefills the editable message; staging, committing and pushing remain explicit
user actions. It cancels on view/scope changes or message edits and ignores
late answers. The Git index and HEAD must still match before and after inference.
See [Developer Git](developer-git.md) for data limits and amend behavior.
