Clearer downloads and working project chat engines.

- Show private AI downloads alongside regular downloads, with the same download animation and progress button. Click with unseen downloads to see recent files; otherwise open the full Downloads page.
- Drag completed files from the recent-downloads popup or Downloads page into Finder. Downloads, History and Archive have compact layouts, reliable scrolling and clearer light-mode colors.
- Closing AI activity no longer requests keyboard focus while the user is typing on another page.
- OpenCode accepts larger model catalogs and explicitly targets the linked project. T3 uses the current project and provider APIs, supports follow-up messages and supplies a fresh scoped browser connection for each run.
- OpenCode and T3 share the existing linked-project workflow. A small breadcrumb above the composer opens the project controls without occupying the typing area. Project scope, access checks and Stop controls remain enforced.

Migration: select a group and link its project folder before using OpenCode or T3. Older T3 scratch chats migrate to that folder on the next explicit Send, retaining Kudium conversation history and the original T3 threads. Chats already bound to another linked folder need their original project or a new chat. Direct API and existing external browser MCP tools retain their existing workflow.

Versions 1.0.18 and 1.0.19 require one manual installation of 1.0.20 or later to restore update checks.
