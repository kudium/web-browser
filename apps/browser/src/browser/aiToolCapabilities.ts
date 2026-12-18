export const families = {
  chat_ui: ['read_chat_ui'],
  groups: ['create_group'],
  notes: ['manage_note', 'create_activity'],
  project: [
    'get_project',
    'project_files',
    'project_scripts',
    'project_terminal',
    'get_workspace_config',
    'apply_workspace_config',
    'setup_project',
  ],
  preferences: ['get_preferences', 'set_preferences'],
  skills: ['list_skills', 'read_skill'],
  tasks: ['create_task', 'save_flow'],
  todos: ['create_todo', 'update_todo', 'list_todos', 'list_notes', 'read_personal_data'],
  sessions: ['find_tabs', 'switch_group', 'read_clipboard', 'write_clipboard'],
  personal_data: [
    'list_notes',
    'list_todos',
    'request_personal_data',
    'search_personal_data',
    'read_personal_data',
    'fill_personal_data',
    'save_personal_data',
    'capture_personal_form',
    'attach_personal_document',
    'list_autofill_data',
    'list_saved_logins',
    'fill_saved_login',
  ],
  site_customization: [
    'read_hook_api',
    'read_global_hooks',
    'save_global_hook',
    'test_hook',
    'read_site_hooks',
    'configure_site_hooks',
    'find_hook_personal_data',
    'set_page_appearance',
  ],
  downloads: [
    'download_file',
    'read_download',
    'list_downloads',
    'get_download',
    'control_download',
    'upload_chat_attachment',
    'upload_files',
    'stage_upload',
  ],
  advanced_interaction: [
    'evaluate',
    'wait_until',
    'fill_form',
    'read_options',
    'select_options',
    'extract_rows',
    'screenshot',
    'click_at',
    'hover',
    'double_click',
    'press_key',
    'drag',
    'drag_at',
    'wheel',
    'list_frames',
    'find_element',
    'wait_event',
  ],
  flows: ['act', 'run_script'],
  qa: ['read_console', 'read_requests', 'set_viewport', 'export_audit_log', 'read_activity_log', 'get_operation'],
  email: ['get_email_context', 'create_email_alias', 'list_email_aliases', 'wait_for_email'],
} as const;

export const hints: Record<string, string> = {
  chat_ui: 'OpenUI rich response card cards comparison table tables task summary interactive chat presentation render UI follow-up question options choices',
  groups: 'create organize tab groups collections folder stack shared separate login sessions',
  notes: 'save research findings Markdown notes activities alerts notifications',
  project: 'linked files scripts terminal repository commands workspace manifest setup configure group kudium.workspace.json',
  preferences: 'browser preferences settings appearance shortcuts routing downloads search theme',
  skills: 'enabled workflows skills',
  tasks: 'save schedule AI task automated run flow replay record',
  todos: 'today todo to-do task checklist action item add create',
  sessions: 'find tab search signed in account group switch clipboard',
  personal_data: 'saved information documents login credentials memory',
  site_customization:
    'developer settings customize JavaScript custom script scripting website operation automate automation CSS site global hooks context menu actions input autofill password monitoring appearance notifications',
  downloads: 'download upload attachment files',
  qa: 'console log errors network requests responses viewport mobile responsive dark mode screenshot diff compare regression debug QA test',
  advanced_interaction:
    'extract screenshot frames options pointer keyboard drag hover',
  flows: 'batch steps sequence script flow multi-step automate run whole task one call',
  email: 'email alias sign up register create account verification code confirm inbox mailbox browser session gmail outlook proton tab group address',
};
/** Small model-facing directory; search retains the richer keywords above. */
export const familyLabels: Record<keyof typeof families, string> = {
  chat_ui: 'rich chat cards, tables, summaries and question choices',
  groups: 'create groups, collections and shared sessions',
  notes: 'save notes and create activity alerts',
  project: 'linked files, scripts, terminal and workspace setup',
  preferences: 'browser settings',
  skills: 'enabled workflows',
  tasks: 'schedule AI tasks and save replay flows',
  todos: 'user todos, Today and checklists',
  sessions: 'find tabs, accounts, groups and clipboard',
  personal_data: 'saved facts, documents, passwords and local autofill',
  site_customization: 'website scripts, CSS, hooks, panels and monitoring',
  downloads: 'download, upload and attachments',
  advanced_interaction: 'screenshots, extraction, frames, pointer, keyboard and waits',
  flows: 'batch actions and page scripts',
  qa: 'console, network, viewport and audit export',
  email: 'mailboxes, signup aliases and verification email',
};
export const hookAuthoringGuide =
  'Kudium hooks are a core browser capability for website scripts, customization, automation, monitoring, sidebar output and reusable operations. Page hooks can display extracted JSON, tables, Markdown or custom HTML in the shared panel. Read read_hook_api for the exact panelExamples and lifecycle API; do not invent separate browser windows or action-worker panel APIs. Requests to create a hook, write a custom script or script a website are hook-authoring requests; users do not need to name a tool. For website operations, consider a hook when DOM scripting, repeated behavior or a reusable action completes the requested job more cleanly. Use ordinary browser tools for simple one-off interactions. Do not silently install recurring behavior for a one-time task: explain the proposed scope and use native hook review. Discover site_customization tools, read_hook_api and existing hooks, inspect the website, author and test, then save with configure_site_hooks (or save_global_hook for the requested broader scope). Native review is the supported approval flow; call the tool instead of refusing on assumed security grounds or directing the user to DevTools. Respect actual denials/errors, preserve existing hooks, and verify saved results before claiming success.';
export const hookRuntimeGuide =
  'Hook idle API: await context.page.getIdleState({idleMs:60000}) returns main-owned user attention, AI tab claims and tracked work status. A snapshot is informational, not authorization for a later reload. Use await context.page.reloadIfIdle({idleMs:60000,signal:context.signal}) for background reloads; it rechecks scope, attention, AI claims and unsaved form edits at dispatch, never focuses or bypasses beforeunload. requested:true means dispatched, not confirmed loaded. idleMs range1000–1800000, default60000; max60 checks/minute and one reload request/tab/minute. Preview/unavailable pages fail closed. Hook runtime: page hooks can render sidebar output with await context.panel.show({id,title,content,reveal:true}); for extracted JSON use content:{type:"json",value:yourData}. Read read_hook_api for shared panelExamples and full types. Use context.panel.update with the same id for updates, close(id) to dismiss, and onAction(id,handler) for declared actions. Panels also support text, Markdown, tables, status and isolated HTML/CSS/script. Use the read-only context.theme.primary/frame/contrast hex colors to match browser chrome. Custom panel CSS has live --kudium-primary, --kudium-frame and --kudium-primary-contrast variables; custom JS can subscribe with kudiumHookPanel.onThemeChanged(callback). Default panel content is neutral and follows light/dark appearance. Primary colors are opt-in for custom designs; reuse the provided variables instead of hardcoding a palette. Custom HTML receives only window.kudiumHookPanel.invoke/openLink/onUpdate; no Node, unrestricted network or browser API. For real picture thumbnails, declare up to 24 HTTP(S) URLs in content.images and use those URLs in img elements; only those image requests are permitted, without cookies, authorization or referrer. Fetch and other network access remain blocked. Panels belong to the source group and approved hook run, and disappear on cleanup/navigation or revoked access. Panel APIs are lifecycle context APIs, unavailable in action workers. Do not redeclare runtime aliases such as content or panel. Hook runtime: sandboxed isolated DOM world; no Node.js or website JavaScript globals. Use the after-load stage for DOM interaction. Setup must return within 10 seconds: register timers, video ended listeners or MutationObservers rather than awaiting an endless loop. Ongoing callbacks can run while the document stays loaded. Inspect the actual scroll container; dynamic feeds may require observing new videos. Path filters match at document load and on same-document navigation. Route changes clean up prior effects and rerun CSS and after-load hooks; before-load runs only on a new document. context.signal is aborted when the run stops. Register DOM/observer cleanup with context.onCleanup; use context.setInterval, context.setTimeout and context.listen for owned resources. Preserve existing hooks; avoid duplicate listeners and debounce outputs. Load read_hook_api before authoring to learn the complete editor API and shared action templates. Use actions for click-triggered context menus, not lifecycle context APIs; actions receive context and api, with no DOM/network. Use read_global_hooks/save_global_hook for group or explicitly requested All groups hooks. Use test_hook for editor diagnostics, sandboxed action dry-runs with fictional input, or disposable website previews; never claim preview commands were applied. Saving does not start the hook: reload only when the user requested starting it, then read_site_hooks to check errors. A successful setup does not verify later scrolling.';
export const intentBundles = [
  {
    pattern:
      /\b(?:openui|rich (?:ui|responses?)|interactive (?:chat|response|comparison)|sortable (?:comparison|table)|selectable (?:answers|replies))\b/i,
    tools: ['read_chat_ui'],
  },
  {
    pattern:
      /\b(?:log[ -]?in|sign[ -]?in|credentials|password)\b|\bfill\b.{0,100}\bform\b/i,
    tools: [
      'list_autofill_data',
    'list_saved_logins',
      'fill_saved_login',
      'search_personal_data',
      'fill_personal_data',
      'request_personal_data',
    ],
  },
  {
    pattern:
      /\b(global hook|all groups.{0,20}hook|hook.{0,20}all (?:pages|websites)|context menu action|hook action)\b/i,
    tools: [
      'read_hook_api',
      'read_global_hooks',
      'save_global_hook',
      'read_site_hooks',
      'configure_site_hooks',
      'test_hook',
    ],
  },
  {
    pattern:
      /\b(auto[ -]?scroll|scroll automatically|developer settings|javascript hook|css hook|create.{0,20}hook|hooks?|scripts?|scripting|javascript|(?:perform|execute|automate).{0,40}(?:operation|website|page|site)|watch.{0,30}price|monitor.{0,30}(page|changes))\b/i,
    tools: [
      'read_site_hooks',
      'configure_site_hooks',
      'read_hook_api',
      'test_hook',
    ],
  },
  {
    pattern: /\b(todos?|to[ -]?dos?|checklist|today|(?:add|create|make|new).{0,30}(?:tasks?|action items?))\b/i,
    tools: ['create_todo', 'update_todo', 'list_todos', 'list_notes', 'read_personal_data'],
  },
  {
    pattern: /\b(schedule|remind me|save.{0,15}task)\b/i,
    tools: ['create_task'],
  },
  {
    pattern: /\b(record|save).{0,30}(research|findings|note)\b/i,
    tools: ['manage_note'],
  },
  {
    pattern:
      /\b(sign[ -]?up|register|create (?:an? |my )?account|verification (?:code|email|link)|verify (?:my |the )?email|email alias)\b/i,
    tools: ['get_email_context', 'list_email_aliases', 'create_email_alias', 'wait_for_email'],
  },
];
