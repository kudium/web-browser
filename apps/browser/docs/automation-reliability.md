# Automation reliability

The Page API and MCP tools share schemas, target validation, permissions and
execution ownership. `AI_SCRIPT_API_DESCRIPTION` is the shared API reference
used in both provider schemas and MCP. Agent-facing examples are in
`mcp/SKILL.md` and `packages/mcp/SKILL.md`.

- Bind runtime IPC calls to the initiating `AIControllerSessions` context.
  Never infer ownership from the focused tab. `finish` and request cleanup
  release only that controller's claims. Real conflicts include owner metadata.
- Editable text is mutable state, not element identity. Signatures still check
  attributes and structural identity; replacement, relabelling and protected
  field changes invalidate a target. Rich-text insertion uses native input and
  preserves the selection, formatting, quote and signature. `fill` replaces.
- Keep snapshots keyed by tab and frame. Propagate the selected frame through
  lookups and input, including srcdoc. Exact visible text leaves are legitimate
  targets; associated HTML labels resolve to their controls. Coordinate bounds
  and ambiguity checks remain enforced.
- Native reviews notify `AIExternalOperations`. It returns a pending receipt
  while retaining the original execution until approval or cancellation. Polls
  never execute another copy. HTTP completion after a pending receipt does not
  cancel the held review. Disconnect, Stop and expiry cancel remaining work.
- `AIUploadData` stages controller-scoped private bytes in owner-only temporary
  files. Validate base64, exact offsets, decoded chunk/file/total limits and
  SHA-256. Stream checksum work. Attach through the existing upload pipeline;
  absent project metadata means an outside-project upload, not an unavailable
  upload feature. Never require public document links.
- Activity reads expose only the caller's scoped diagnostic metadata, never
  tool arguments, page text or another controller's records.
- Production relay state uses PostgreSQL. Valid connector authorization remains
  valid while a browser is offline. OAuth failures carry recovery codes for
  expired, revoked, missing or disabled devices; retain the HTTP OAuth challenge.

Regression checks: `aiExternalOperations`, `aiUploadData`, `aiScriptApi`,
`aiScriptRuntime`, `ai`, `aiFrames`, `aiSnapshot`, `aiControllerSessions`,
`mcpToolResult`; `.erb/scripts/ai-automation-contract-smoke.cjs` exercises actual
MCP clients and native Electron input with synthetic pages/files. PostgreSQL
relay tests use a dedicated database supplied as `TEST_DATABASE_URL`.

These fixtures verify local behavior, not live Zoho/Paga compatibility or
production deployment. The cloud schema migration and deployment are required
before durable relay changes reach live connections. Existing lost credentials
may require one new pairing; do not rotate a saved device on transient failures.


## Form operations

`aiFormFields` is shared validation for provider and MCP batch calls. `fill_form`
uses the existing type, select_options and click tools, then verifies every
requested control in one isolated-page program and returns a final snapshot.
No second permission implementation or implicit form submission is introduced.
Ordering is explicit; final verification catches cascade resets without reading
protected values into the result. Contextual labels are only inferred from a
nearby single-control field, after explicit ARIA/HTML labels. Option descendants
are not duplicated with their labelled interactive ancestor.

Viewport clicks hit-test the actual DOM leaf in a recent unchanged snapshot's
viewport, resolve a new target receipt, and use the regular native pointer path.
They do not relax target-relative coordinate bounds or protected file inputs.
Tab waking reuses select_tab, scope/lock checks and bounded UI confirmation.
`.erb/scripts/ai-form-smoke.cjs` exercises roles, plain pointer options, waits,
page coordinates, batch verification/cascade resets, checkbox state and waking
through actual MCP clients in Electron. It uses a synthetic OPay-like form,
not a live account, and is included in the desktop regression runner.
