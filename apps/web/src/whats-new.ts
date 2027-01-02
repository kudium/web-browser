export const whatsNew = [
  {
    version: '1.0.79', date: '2027-01-01', title: 'Float panels and choose where links open',
    highlights: [
      ['Independent panel windows', 'Drag a built-in panel, extension or hook out of the browser. Move the window by its title or drag the six-dot grip back to the browser to dock it.'],
      ['Open in', 'Search tab groups or choose Quick tabs for links from other apps. Choose Always open in to remember a group for that hostname. A single matching unlocked group can open directly.'],
      ['Pinned tabs first', 'Pinned tabs appear at the top of their group. Unpin a nested tab to return it to its previous parent when available.'],
      ['AI page reports', 'Kudium distinguishes visible dialogs from hidden and covered ones. Page identifiers help detect when a screenshot or action report is out of date.'],
      ['Sign-in popups', 'Popups stay connected to their original tab when website and browser security rules allow it.'],
      ['Compact alerts', 'A countdown shows when an alert will close. Actions stay within reach in narrow windows.'],
    ],
  },
  {
    version: '1.0.78', date: '2026-12-30', title: 'Lock Kudium and stay up to date with fewer interruptions',
    highlights: [
      ['Browser lock', 'Set a passcode in Privacy & security. Choose when to lock after inactivity, screen lock or sleep, and whether AI can keep working. On supported Macs, click the lock screen background to use Touch ID.'],
      ['Website notifications', 'Supported sites can send notifications after you close their tabs. Calendar reminders disappear automatically and can include a link to the event or meeting.'],
      ['Quieter extension updates', 'Updates with the same or fewer permissions install silently. Kudium still asks before granting broader access.'],
      ['Page hooks', 'Install a new hook from the panel picker. Routine completions appear under Hook runs in Activity, keeping updates and errors easy to find.'],
      ['Copy for AI', 'Copy tab, group and collection links even when the page has keyboard focus.'],
    ],
  },
  {
    version: '1.0.77', date: '2026-12-28', title: 'Switch panels faster and clear old data automatically',
    highlights: [
      ['Faster panels', 'Notes, Activity, Chat and Panels open sooner when you have many tabs. Activity shows the latest 100 updates with Show more for the rest.'],
      ['Clear old data', 'Choose how long to keep history, activity, AI logs and notes in Privacy & security, or pick Never. Activity now clears after 30 days by default. Notes are kept unless you choose a period, and notes with to-dos are always kept.'],
      ['Choose a session when moving tabs', 'If the destination group already has a session for the site, use it or replace it with the one from your tab. New groups start untrusted.'],
      ['Tidier groups', 'Auto tidy keeps pages from the same site together unless you move a tab to the main list yourself.'],
      ['Remember AI approvals', 'Always allow this action now lasts across restarts for matching website actions. Review or revoke saved actions in AI Assistant settings.'],
      ['Unread in every layout', 'Unread tabs appear below Quick Tabs in all four Space layouts.'],
    ],
  },
  {
    version: '1.0.76', date: '2026-12-27', title: 'Recover your workspace and send files to devices',
    highlights: [
      ['Recover a window', 'If the interface crashes, Kudium reloads the controls, reconnects to surviving pages and restores the split layout and active panel.'],
      ['Work across screens', 'Browser and device actions can run independently on the same AI connection. Device typing works in more text editors.'],
      ['Send files and text', 'Send files to Android Downloads or to iPhone through iCloud Drive. Send photos and videos directly to iOS simulators. Copy text to supported device clipboards and manage AI permissions in Devices settings.'],
      ['Navigate panels', 'Scroll arrows help you reach hidden panel tabs. Page media has a simpler gallery header.'],
    ],
  },
  {
    version: '1.0.75', date: '2026-12-27', title: 'Tidy tabs across related subdomains',
    highlights: [
      ['Group related pages', 'Auto tidy and Tidy tabs now recognize sibling subdomains such as docs.example.com and support.example.com. Separate login profiles, ports and distinct sites on shared hosting stay apart.'],
      ['Catch redirects', 'Auto tidy rechecks the group you just left when a page finishes navigating to a related address.'],
    ],
  },
  {
    version: '1.0.74', date: '2026-12-27', title: 'Keep groups tidy and restore your windows',
    highlights: [
      ['Organize new tabs', 'When you leave a group, Auto tidy tabs nests new pages from the same site. Turn it off in Space settings to use Tidy tabs manually.'],
      ['Manage whole groups', 'Workspace preferences show each group once with its space and tab count. Reorder groups or move them to Archive.'],
      ['Restore your windows', 'Restore saved workspace reopens regular windows with their previous sizes, positions and selected tabs. Private and temporary windows stay out of the saved session.'],
      ['Lighter panels', 'Glassy panels follow the space background with compact headers and stable tab controls. Customize the effect in Appearance.'],
      ['Remember AI approvals', 'Authenticated connectors can remember matching actions during a session, including a repeated script with the same inputs on the same page.'],
    ],
  },
  {
    version: '1.0.73', date: '2026-12-26', title: 'Review unread tabs after AI work',
    highlights: [
      ['Find unread tabs', 'Press Option+U to see background tabs an assistant worked on. Search across groups or expand a section to review its tabs.'],
      ['Leave a reminder', 'Right-click a tab and choose Mark as unread. A blue dot stays on the tab until you revisit it or mark it as read. Regular windows share these reminders across restarts.'],
      ['Return to the right window', 'Opening an unread tab returns you to its original window. AI handoffs and tab-specific approvals follow the page, even when it is detached.'],
      ['Share Devices across windows', 'Paired assistants can find the open Devices panel without switching groups. On iPhone, Kudium checks which app is in front after a manual switch.'],
    ],
  },
  {
    version: '1.0.72', date: '2026-12-26', title: 'Give each Space its own colors',
    highlights: [
      ['Choose a look', 'New Spaces start with a suggested gradient and matching panels. Pick a solid color, gradient or icon, then use Apply to save without closing the dialog. Existing Spaces keep their settings.'],
      ['Follow the page', 'Website color and smooth 3D ambient lighting start on for new Spaces. The last website color stays in place while the next page loads. Adjust the effect in Customize.'],
      ['Use ambient colors in hooks', 'Enabled page hooks can read colors and brightness from visible media in the focused page outside private windows. Workspace hooks work with page overrides off.'],
      ['Test apps from your Mac', 'Preview a paired iPhone over Wi-Fi. Open More controls to launch a link, relaunch an app or switch between light and dark mode on supported devices.'],
    ],
  },
  {
    version: '1.0.71', date: '2026-12-26', title: 'Close nested tabs and keep your place',
    highlights: [
      ['Close a child tab', 'Command+W closes a nested tab and moves its children up one level. On a main tab, the same shortcut unloads the page and keeps the tab saved.'],
      ['Undo with Command+Shift+T', 'Reopen a closed tab under its original parent. Nested Quick Tabs can be reopened in the same window while their parent stays open.'],
      ['Trust one AI connection', 'Choose Always allow for this connection (Full access) on eligible prompts to allow supported actions across permitted sites, including posting and uploads. Revoke access in External AI settings or disconnect to end it.'],
      ['Fewer prompts for replies', 'Payment words in X reply drafts and quoted posts are less likely to trigger transaction warnings. Payments and account deletion still require approval.'],
    ],
  },
  {
    version: '1.0.70', date: '2026-12-25', title: 'Find groups and tabs without leaving your page',
    highlights: [
      ['Search in place', 'Click a heading in Group View to filter groups, tabs, Favorites or Quick Tabs. Add a tab from the group header.'],
      ['Browse nested Quick Tabs', 'Expand related tabs together. Compact grids of site icons make stacks easier to recognize across the sidebar.'],
      ['Jump between groups', 'Press Command+Option+0 for Favorites, 1 for Quick Tabs or 2 through 9 for groups. Later groups use Command+Option+Shift and a letter. Hold Command to see the shortcuts.'],
      ['Choose your own shortcuts', 'Right-click a group and choose Group shortcut to reserve a number or letter for that space. Command+Option+Up or Down cycles through groups.'],
      ['Stay on the same display', 'If macOS sends the browser to another monitor when you exit full screen, Kudium moves it back to the original display while it remains connected.'],
    ],
  },
  {
    version: '1.0.69', date: '2026-12-25', title: 'Switch panels without losing your place',
    highlights: [
      ['Open panels as tabs', 'Choose Single panel in Panel options. Switch on mouse press, close a tab or right-click to pin it. Labels stay in place when you hover.'],
      ['Keep your edits', 'Hide Developer and return to your unsaved work. In Group View, open the terminal for the group you are browsing without switching the active page.'],
      ['Steadier floating windows', 'Resize the sidebar or browser without reloading styles in detached panels.'],
      ['Trust one AI connection', 'Give a connection Full access in External AI settings or during an eligible review. You can revoke it at any time. Access ends on disconnect.'],
      ['Fewer false alarms', 'Drafts that mention payments are less likely to trigger a transaction warning. Recognized transactions and account deletion still require approval.'],
    ],
  },
  {
    version: '1.0.68', date: '2026-12-24', title: 'Faster iPhone scrolling and a steadier sidebar',
    highlights: [
      ['Scroll a wired iPhone', 'Vertical drags start earlier. Repeated gestures can send the screen dimensions and movement together, and trackpad scrolling slows smoothly before release.'],
      ['Check your connection', 'See whether your iPhone is on USB or Wi-Fi. Open the activity indicator for preview timings and an optional H.264 video mode.'],
      ['Keep devices connected', 'Switch sidebar pages without disconnecting your devices. Preview and AI access pause while Devices is hidden.'],
      ['Find panels and hooks', 'Search the Panels picker for pages and hooks available on the current website.'],
      ['Choose a saved login', 'Autofill suggestions lead with the saved value and can show the matching account on a separate password step.'],
    ],
  },
  {
    version: '1.0.67', date: '2026-12-23', title: 'Keep multiple devices connected',
    highlights: [
      ['Switch without losing your place', 'Open another phone, simulator or emulator from the device name above the preview. Click a live thumbnail to return to an open session.'],
      ['Control virtual devices', 'Expo Device Hub installs automatically on first use. Supported virtual devices follow the pointer as you drag.'],
      ['Follow iPhone activity', 'The preview can refresh during gestures. When USB video is unavailable, Kudium shows Screenshot preview and retries the video connection.'],
      ['Pause AI control', 'Assistants receive a clear pause notice and instructions to wait for you. Only the focused device accepts AI actions.'],
      ['Work in detached windows', 'Browser menus and extension controls follow the window you are using. AI can recognize more web editors and verify text entry.'],
    ],
  },
  {
    version: '1.0.66', date: '2026-12-22', title: 'Control a phone from the Devices panel',
    highlights: [
      ['Find your devices', 'Enable Devices in Preferences to see connected phones, iOS simulators and Android emulators together. Start a virtual device or open a running one. Kudium remembers your last choice.'],
      ['Make room for the screen', 'Choose a 3D frame or a flat preview. Controls sit beside the screen, and permission requests float over it without moving the preview.'],
      ['Work with an assistant', 'Let AI inspect and navigate an app while you watch. You can approve a single request or remember specific actions for that app during the session. Take over to stop AI control.'],
      ['Keep your panel in place', 'Switch tabs without incoming hook output replacing the panel you selected.'],
      ['Check local sites', 'Use extensions on localhost and loopback pages where you have granted site access.'],
    ],
  },
  {
    version: '1.0.65', date: '2026-12-21', title: 'Fewer unexpected reloads',
    highlights: [
      ['Stay on the page you opened', 'Kudium avoids replaying old addresses when a search page changes its URL, a detached tab saves its state or you navigate while a tab is starting up.'],
      ['Keep Favorites in view', 'Opening a favorite in Group View keeps the list visible. Use Show tab in group to switch to its group. The expanded sidebar respects your Folder or Stack choice.'],
      ['Find tabs more easily', 'Quick Tabs stays the same height as you type. Reopen Closed Tab restores the most recently closed tab in the current space.'],
      ['Review settings with AI', 'Preview changes to search engines and other supported preferences, approve them in Kudium and undo changes from local history.'],
      ['Camera and microphone access', 'Kudium checks Mac permissions after you allow a site and offers a shortcut to System Settings if access is blocked.'],
      ['Trust Wallet setup', 'Trust Wallet recognizes existing website access and can open its side panel from setup. Use password unlock on Mac. Touch ID remains unavailable for this extension.'],
    ],
  },
  {
    version: '1.0.64', date: '2026-12-21', title: 'Return to the right tab',
    highlights: [
      ['Pick up where AI paused', 'Click the link in a handoff to open the exact tab that needs your attention. The link stays in chat history, even if several tabs have the same page open.'],
      ['More control over website actions', 'AI pauses a sequence of actions for human verification, respects website cooldowns and asks before recognized payments and transfers, even in Full access.'],
      ['A sidebar for each space', 'Choose Group View to see groups alongside the tabs in the selected group. Set a layout for one space or use the default from Preferences.'],
      ['Larger extensions', 'Kudium can install larger Chrome Web Store extensions. Files are extracted in chunks while signature checks and size limits stay in place.'],
      ['Use local models', 'OpenCode can find models already installed in Ollama on your Mac.'],
    ],
  },
  {
    version: '1.0.63', date: '2026-12-21', title: 'A workspace for every chat',
    highlights: [
      ['Use AI across the browser', 'Choose All groups to use T3 Code or OpenCode without linking a project. Your workspace stays selected when you switch tabs. Click the folder above the message box to open it in Finder.'],
      ['Use your existing sign-in', 'Full access lets T3 Code and OpenCode use their normal sign-ins and run tools with your Mac permissions, including outside the workspace. Choose Standard or Ask first for a sandboxed Kudium Workspace.'],
      ['Reuse AI downloads', 'AI can attach a completed download to a form in the same group. Manage temporary downloads and how long they stay on your Mac in Preferences › Storage.'],
      ['Speak your message', 'Dictate a draft in chat, review it and send it when you’re ready.'],
      ['Listen to articles', 'Read aloud from the sidebar and choose a voice for listening on your Mac.'],
    ],
  },
  {
    version: '1.0.62', date: '2026-12-18', title: 'Terminals that remember',
    highlights: [
      ['Terminal tabs stay with their group', 'New terminal tabs and their folders are saved with the group. They come back after a restart and after you archive and reopen the group. Deleting a group still removes its terminal history.'],
      ['Familiar Mac shortcuts in the terminal', 'Command-Left and Command-Right jump to the start or end of the line, Option-Left and Option-Right move by word, and Command-Delete clears to the start of the line. Command-Up and Command-Down scroll to the top or bottom.'],
      ['Discuss a to-do with AI', 'Right-click a to-do suggestion in the sidebar and choose Discuss with AI. The chat opens with the task ready, and you can edit it before sending.'],
      ['AI is clear about your to-dos', 'When a to-do list is not shared with AI, AI now says so instead of saying you have none. Turn on Allow AI access for the list to let AI read it.'],
      ['Longer AI tasks', 'AI is less likely to stop with a context window error. Older page reads are shortened when space runs low, and AI reads the page again if it needs the details.'],
    ],
  },
  {
    version: '1.0.61', date: '2026-12-18', title: 'A more helpful AI and a quieter sidebar',
    highlights: [
      ['AI suggests follow-ups', 'When a task needs checking later, AI offers a to-do with a link back to the tab. Click it to add it. AI can mark it done afterwards, and when it has nothing to do it can look at what is due today. Turn this off in Preferences › AI Assistant.'],
      ['Fewer interruptions from AI', 'Approve an action and switch the task to Full access in one step. AI also waits for pages that are still loading instead of giving up, and hands human checks such as CAPTCHAs to you with a link to the tab.'],
      ['A clearer Activity page', 'AI no longer adds routine run receipts there. A question waiting for your answer is removed once you reply.'],
      ['Previews that stay out of the way', 'Hover previews for Favorites open beside the sidebar instead of over your other favorites and groups, so they no longer block clicks.'],
      ['See where a tab belongs', 'Tab tooltips and previews show the tab’s group and the @name AI uses for it.'],
      ['Easier recovery', 'If part of the browser fails to load, Reload window fixes it without quitting Kudium.'],
    ],
  },
  {
    version: '1.0.60', date: '2026-12-17', title: 'Quick tabs that keep your place',
    highlights: [
      ['Keep your quick tabs', 'Quick tabs in each space share a login and stay on this Mac after a restart. Choose when unused tabs close, set a custom number of hours, or choose Never. Private and temporary windows keep quick tabs in memory only.'],
      ['A quieter Quick tabs heading', 'Click the heading to open a quick tab. Add and Close all appear on hover or keyboard focus, with tighter spacing in empty spaces. Closing tabs keeps their login.'],
      ['Find the right group', 'Keep in a group, Move to Group and Copy to Group use the searchable group picker. Locked groups stay hidden.'],
      ['Connection settings for each group', 'Set a group’s proxy, check its IP address on request, and choose how to handle unencrypted pages. Groups sharing a login share these connection settings.'],
      ['Steadier extension sign-in', 'Extensions can find, reuse and close their own popup windows, with better cleanup when a popup closes.'],
    ],
  },
  {
    version: '1.0.59', date: '2026-12-17', title: 'Use passkeys from your phone',
    highlights: [
      ['Your phone’s passkeys, on your Mac', 'When a website asks for a passkey, choose Use your phone and scan the code with an iPhone or Android phone. Keep Bluetooth on for both. macOS asks for Bluetooth access the first time.'],
      ['No more endless redirects', 'Websites such as Google wait for your choice when no passkey is found, instead of reloading over and over.'],
      ['Steadier with Bitwarden', 'Its passkey suggestions stay available while you sign in. If it is turned off for a website, Kudium tells you where to look.'],
      ['Snooze a to-do', 'Point to a to-do suggestion in the sidebar and use the clock to hide it for an hour, until tomorrow or until next week.'],
    ],
  },
  {
    version: '1.0.58', date: '2026-12-17', title: 'AI apps reach the right tab group',
    highlights: [
      ['Paste a link and go', 'Give an AI app a Kudium group or tab link and it goes straight there. If group changes need your approval, Kudium asks you.'],
      ['AI keeps its place', 'AI apps return to the group they were using when they reconnect, instead of starting somewhere else.'],
      ['Easier to find the right group', 'When group changes are always allowed, AI can tell groups with the same name apart by their collection. Locked groups stay protected.'],
      ['One step after updating', 'Reconnect Kudium Browser in your AI app to use these improvements.'],
    ],
  },
  {
    version: '1.0.57', date: '2026-12-16', title: 'Search every tab in a space',
    highlights: [
      ['Groups or Tabs', 'Open the space search and choose what to look through. Tabs lists every open tab in the space, including those inside closed groups. Your choice is remembered.'],
      ['Made for the keyboard', 'Press Enter to open the first match, or use the arrow keys to move through the list.'],
      ['Quick with hundreds of tabs', 'Results update as you type, even in very full spaces.'],
    ],
  },
  {
    version: '1.0.56', date: '2026-12-16', title: 'A calmer, more solid browser',
    highlights: [
      ['Pages as clean panels', 'Keep up to six websites side by side. Drag them to any side, resize them, or shrink one to a small preview.'],
      ['AI works in the background', 'It uses its own tabs and leaves yours in front. The browser comes forward only when you ask or your decision is needed.'],
      ['A better Ctrl+Tab', 'Recent tabs appear in an even grid with larger previews. It works from side panels too, across spaces and after a restart.'],
      ['Notes and to-dos together', 'Every checkbox in a note is a to-do, dated today unless you change it. This replaces separate reminders.'],
      ['Faster search', 'Websites complete as you type. Search suggestions can be turned off in Preferences, and private windows never send them.'],
      ['A tidier sidebar', 'Search uses the full width. Favorites switch between icons and a list to fit, with Undo.'],
      ['Take a tour', 'See useful features on the real controls. Open it from Browser options.'],
      ['Developer commits work again', 'Committing from the Developer page is fixed.'],
    ],
  },
  {
    version: '1.0.55', date: '2026-12-15', title: 'Project knowledge and clearer Developer tools',
    highlights: [
      ['Keep project knowledge alongside your code', 'Linked projects can keep durable facts, decisions and public links in .kudium/project.md, referenced by the workspace JSON and AGENTS.md. Chat and project tools read scoped notes, and AI instructions encourage verified updates while preserving existing notes.'],
      ['Open project files and repositories quickly', 'Developer’s Links menu opens the workspace JSON and project knowledge in the existing file editor. Repositories found by shared Git discovery appear with their relative folder names.'],
      ['Load saved scripts and terminal definitions', 'Already-linked projects recover missing workspace scripts and named terminal directories without running commands. Terminal tabs show their relative directory, and script commands are available on hover or keyboard focus.'],
      ['Review workspace changes in place', 'Local JSON edits refresh project metadata and offer a compact configuration review without choosing the folder again. Validation errors identify their line and column, and the JSON can be opened directly to fix them.'],
      ['Keep inactive groups tidy', 'Auto-collapse inactive groups after an hour by default, choose a minute-based duration, collapse at the end of the local day, or select Never. Active groups stay expanded, and collapsing keeps their tabs loaded. The scheduler shares the reminder system’s single-deadline timer and does not poll.'],
      ['Keep workspace files concise', 'Tab default URLs are omitted when they match the current URL. Different home URLs remain explicit, and imports preserve the home URL.'],
    ],
  },
  {
    version: '1.0.54', date: '2026-12-15', title: 'Clearer changes, calmer panels and faster navigation',
    highlights: [
      ['Review code changes comfortably', 'The Developer commit preview adds syntax highlighting, search, word wrapping and a context menu. File lists and previews use one scroll area, action buttons stay clear of scrollbars, and unified diffs show one line-number column. Command-F searches inside the file editor.'],
      ['Keep project discovery out of the way', 'Repository discovery continues in the background for larger linked folders. Repositories appear as they are found without time-limit or refresh-to-continue banners.'],
      ['Compact pinned panels', 'Newly pinned panels appear first in a compact tab strip. Hover or focus a tab to unpin it. Recent tabs is available from extension panel pickers and keeps its order stable while you interact, applying pending visits after the pointer and keyboard focus leave.'],
      ['Navigate with familiar shortcuts', 'Hold Command to reveal shortcuts for available controls. Space search includes group suggestions and keyboard navigation, and Favorites layout is shared across browser windows.'],
      ['More expressive conversations and todos', 'Chat reactions can be updated or removed, and todo titles support multiple lines while preserving completion controls.'],
      ['Protected-media runtime on Mac', 'Mac installers include the pinned Castlabs Electron runtime and verified VMP signing. Widevine initializes in the background; a protected page opened before initialization completes may need a reload.'],
    ],
  },
  {
    version: '1.0.53', date: '2026-12-13', title: 'Reliable todo actions in the sidebar',
    highlights: [
      ['Complete tasks from Suggestions', 'Hovering a todo in the space sidebar reveals its Complete button again. Click it or use the keyboard to complete the task and move to the next one.'],
      ['Clear feedback while saving', 'The completion control stays visible while the task saves. If saving fails, the task remains available to retry. Blank window headers remain draggable.'],
    ],
  },
  {
    version: '1.0.52', date: '2026-12-13', title: 'Favorites that work your way',
    highlights: [
      ['Favorites, in a readable list', 'Choose Icons or List from the Favorites menu. The vertical list sits beside your current space on wider windows and stacks neatly in narrower ones. Favorite a single tab or a whole group, drag to reorder, or use Alt with the arrow keys.'],
      ['Find the original tab', 'Show tab in group reveals a favorite tab in its owning group, including groups in another space. The minus button removes only the shortcut, keeping the tab or group open. Both controls appear on hover or keyboard focus.'],
      ['Share a collection with AI', 'Copy for AI provides references to a collection and its groups and tabs. AI tools read these through the existing scoped browser access, with consistent menu labels and a short copied countdown.'],
      ['Reliable sidebar controls', 'Space search responds across the whole input area while blank header space remains draggable. Favorite previews stay in front of the sidebar, and drop feedback describes the actual destination.'],
    ],
  },
  {
    version: '1.0.51', date: '2026-12-13', title: 'Simpler Autofill and quicker panel navigation',
    highlights: [
      ['Autofill follows your page', 'Autofill refreshes after page navigation, route changes and cached-page restores. Suggestions lead with saved values, and choosing a login fills matching fields without an extra completion dialog. Copy a single value with its separate button.'],
      ['A compact macOS AutoFill shortcut', 'On macOS Sonoma and later, a key button before Settings opens the native field menu for AutoFill and Passwords. Apple handles credential selection and authentication; this does not import or sync the Apple Passwords vault.'],
      ['Save without repeated data', 'Identical saved data is reused, while different accounts and conflicting values stay separate. Review duplicates in Personal Data to combine selected local records with a clear choice of what to retain.'],
      ['Pin the panels you use', 'Pin panel pages to a compact tab row for quicker switching. Panel content stays available between switches, background customizations cover the full panel height, and search results include each group’s AI alias.'],
      ['Clearer copy-link choices', 'Copy Link groups the cleaned page URL and the Kudium tab reference for external AI. Website parameters needed by the page are preserved.'],
    ],
  },
  {
    version: '1.0.50', date: '2026-12-12', title: 'Safer background hooks and steadier AI',
    highlights: [
      ['Hooks know when a page is busy', 'Hooks can check native user attention, AI tab ownership and active work. Guarded background reloads recheck activity and unsaved forms before dispatch, support cancellation and keep focus on your current page. Idle tracking uses native events without background polling.'],
      ['Your browser theme stays yours', 'AI light and dark previews affect only the selected webpage. The browser appearance and unrelated tabs remain unchanged, and temporary page overrides are cleaned up when the run ends.'],
      ['Autofill confirmations fade away', 'Saving a login, password, form or single field closes the Autofill popup and uses the shared countdown toast after a confirmed save.'],
      ['Continue in your desktop app', 'Website app links use the existing external-app permission dialog before opening the registered application. Failed launches give a clear message while keeping the website available.'],
      ['One project breadcrumb for every engine', 'The compact linked-folder control is available for Direct API, OpenCode and T3. Link folder uses the same project controls when no folder is linked.'],
      ['More useful AI activity diagnostics', 'Evaluate receipts include intent, frame and script hash. Optional debug capture shows redacted arguments and script structure while keeping file bytes and sensitive values out of diagnostics.'],
    ],
  },
  {
    version: '1.0.49', date: '2026-12-12', title: 'Clearer downloads and working project chat engines',
    highlights: [
      ['Your AI downloads, visible', 'Show private AI downloads alongside regular downloads. Both reuse the same download animation and progress button. Click when there are unseen downloads for a recent-files popup, or open the full Downloads page when everything has been viewed.'],
      ['Drag files into Finder', 'Drag completed downloads from the recent-files popup or Downloads page into an operating-system folder. Downloads, History and Archive have more compact layouts, reliable scrolling and clearer light-mode colors.'],
      ['Keep typing while AI works', 'Closing AI activity no longer requests keyboard focus, so background work can continue while you fill a form elsewhere.'],
      ['Working OpenCode and T3 connections', 'OpenCode accepts larger model catalogs. T3 uses its current project and provider APIs, supports follow-up messages and gives each run a fresh scoped browser connection.'],
      ['One linked-project workflow', 'OpenCode and T3 chats use the selected group’s linked project. A small breadcrumb above the composer opens the existing project controls. Link a folder before sending; older T3 scratch chats migrate on their next send while retaining Kudium history.'],
    ],
  },
  {
    version: '1.0.48', date: '2026-12-12', title: 'Reliable file transfer and usable linked projects',
    highlights: [
      ['Recoverable private file transfer', 'Transfer smaller files in one call, resume chunked transfers from a verified byte offset, and safely retry accepted chunks. Completed files include size and SHA-256 verification before attachment. Supported authorized file references can transfer larger files privately.'],
      ['Working project files for external AI', 'The advertised nested file requests now validate correctly. Read and save source files with conflict protection, inspect larger text in ranges, and retain protections for sensitive files and project boundaries.'],
      ['Controlled project commands', 'Discover project scripts and run exact approved commands with separate output, exit status, deadlines and cancellation. Sensitive commands and user-authored shell scripts require local review.'],
      ['Live project previews', 'Detect the actual local development-server URL from its output, verify it is reachable, and open a preview in the owning group. Stop controls and session cleanup terminate the server process tree.'],
    ],
  },
  {
    version: '1.0.47', date: '2026-12-11', title: 'More capable external AI and clearer connections',
    highlights: [
      ['Exact page access when needed', 'External AI can evaluate scripts in a selected page or iframe for editors, custom widgets and exact DOM verification. Existing group scope, script consent, timeouts and private audit receipts apply. Ordinary page tools remain available.'],
      ['More reliable file attachments', 'Uploads resolve hidden native file inputs in main frames, open shadow roots and cross-origin frames, including srcdoc editors. Private staged transfer and Page uploads share the same approval and selection checks.'],
      ['Clearer external AI setup', 'MCP configuration stays visible, and the connection picker shows the controls for the selected transport. Account sign-in and relay approval use shared browser dialogs with clearer permission descriptions.'],
      ['Steadier account and relay sessions', 'Desktop account sessions renew while encrypted sync is paused. Expired accounts request sign-in, offline failures retain saved data, and local MCP token rotation clears stale relay sessions.'],
      ['Quieter favorite tabs', 'Favorite tabs no longer show redundant active-tab locator controls.'],
    ],
  },
  {
    version: '1.0.46', date: '2026-12-11', title: 'A cleaner sidebar and welcome tour',
    highlights: [
      ['Clearer folders and groups', 'Aligned folder labels, quieter disclosure controls and shallow nesting make tabs and collections easier to scan. Hover actions keep titles and icons in place.'],
      ['Steadier tab previews', 'Moving the pointer over clipped sidebar rows no longer scrolls or focuses them. Keyboard navigation still reveals the selected row.'],
      ['A simpler welcome tour', 'A focused illustration and compact features make each setup step easier to read, while preserving optional setup and progress.'],
      ['Correct native dependencies on both Macs', 'Apple Silicon and Intel builds install and verify their own native PDF rendering dependencies.'],
      ['More reliable releases', 'Installer uploads retry safely and reuse completed files. Separate architecture builds, detailed phase timings and an optional parallel mode improve release diagnostics.'],
    ],
  },
  {
    version: '1.0.45', date: '2026-12-11', title: 'Cleaner Autofill and more chat engines',
    highlights: [
      ['One suggestion for identical data', 'Autofill collapses identical saved form data across groups in the popup and panel, keeping the current group first. Different usernames, passwords and field values remain separate. Saved records stay intact.'],
      ['Keep the input visible', 'The Autofill popup stays clear of its target input, adjusts when the page moves it, and closes when there is no safe space. The compact Fill form label is visible on hover and keyboard focus.'],
      ['More ways to run chat', 'Choose Direct API, OpenCode or a compatible T3 Code engine from the model picker. External engines require their own installation and provider sign-in. Chat actions use the existing group scope, permissions and Stop controls.'],
      ['More reliable browser actions', 'AI form filling verifies requested fields, uploads support scoped private file data, and pending action reviews retain the original execution. Clearer activity and permission feedback help explain progress.'],
      ['Steadier Cloud relay', 'Relay authorizations are stored in PostgreSQL and connection errors explain when reconnection or authorization is needed. Existing lost authorizations may require one new pairing.'],
      ['Clearer panels and project changes', 'Bitwarden panel compatibility follows the installed package layout, group menus have cleaner spacing, and developer diffs include surrounding file content with steadier scrolling and formatting previews.'],
    ],
  },
  {
    version: '1.0.44', date: '2026-12-10', title: 'Autofill in your panel',
    highlights: [
      ['Fill from the panel', 'Search saved information, use matching website data across unlocked groups, and add new items from the compact plus button. Website matches appear first, with your current group prioritized.'],
      ['Clearer saved information', 'Quiet group sections, aligned icons and labels such as Email and Password make it easier to choose what to fill. The input picker uses the same ranking, and choosing an item fills directly after any required authentication.'],
      ['Choose your Autofill provider', 'Extensions can use the Chromium privacy API to control automatic address and card suggestions and password saving. Manual Kudium Autofill stays available.'],
      ['More extension compatibility', 'Extensions use the shared download library, real frequent-site history, standard event listener queries, saved group reordering and scoped worker debugging. Sync storage is separate from local storage and retained after restart.'],
      ['Steadier connected AI', 'Relay connections have bounded connection waits, quicker recovery and a retry action. Existing explicit group-access policies remain respected.'],
    ],
  },
  {
    version: '1.0.43', date: '2026-12-10', title: 'Quieter AI permissions and clearer connections',
    highlights: [
      ['Full access without repeated prompts', 'Browser actions use one shared permission policy. Full access handles supported clicks, navigation, uploads and runs without repeated approval dialogs, including in private contexts. Protected saved data and explicit group and connection limits still apply.'],
      ['Approval lasts for the session', 'Allowing AI to switch groups stays effective when its group or website action permissions change. A new session, stop, restart or group access policy change resets the approval.'],
      ['Clearer connected AI', 'Connections from the same external AI appear together. Expand them to see recent activity, group scope and effective permissions, or hover a connection to disconnect it. Ended connections are removed automatically.'],
    ],
  },
  {
    version: '1.0.42', date: '2026-12-09', title: 'Shared extension accounts and steadier AI',
    highlights: [
      ['One extension account across groups', 'Extensions installed for All groups share account and settings storage, with persistent data retained after restart. Choose This group for separate extension data. Website sign-in data remains scoped to its group. Vault unlock follows your password manager settings.'],
      ['A better Bitwarden panel', 'Bitwarden opens in a retained, resizable panel. Improved extension context discovery helps verification dialogs find their panel, and passkey feedback uses short, clear messages.'],
      ['Generate passwords from a form', 'Choose Form, then Generate password in the context menu to fill a password field or copy a generated password when no field is available. Web pages in panels use the shared browser context menu.'],
      ['Automatic AI context management', 'AI requests use a bounded context budget and preserve protected instructions and completed actions. Choose Auto or a supported context window, and control group context access per AI session.'],
      ['More reliable rich replies', 'Bounded formatting recovery helps display supported interactive replies, with a readable fallback when a response cannot be rendered.'],
      ['Manage external AI sessions', 'External AI settings show active connections and their group scope, with clearer local and tunnel connection controls.'],
    ],
  },
  {
    version: '1.0.41', date: '2026-12-09', title: 'Interactive replies and a cleaner chat composer',
    highlights: [
      ['Rich responses you control', 'Chat can show sortable comparisons, expandable details, link cards and selectable replies. Rich responses is on by default in the model picker; turn it off for Markdown replies without the extra rich-response instructions.'],
      ['One clear reply flow', 'Required questions show one compact list of choices beside the reply input. Change a selection without duplicating your draft, edit it, and send explicitly. Permissions sits inside the scope picker, and inactive controls stay out of the reply flow.'],
      ['Links open in your group', 'Open response links in a fresh tab in the selected chat group. All groups uses your current group. Link menus and middle clicks follow the same path.'],
      ['Move or copy tabs', 'Group destination menus distinguish matching names with secondary aliases. Copy to Group preserves the original tab. If session copying fails, choose whether to continue without sign-in data; cancellation preserves the original.'],
      ['Quieter update reminders', 'Dismiss Update or Restart reminders for the current version. Updates remain available in Settings, and a new version can appear again.'],
      ['AI-supplied form data', 'AI can enter credentials it already has through the existing action review flow. Filling protected saved credentials still requires local authentication.'],
    ],
  },
  {
    version: '1.0.40', date: '2026-12-07', title: 'Stop AI browser work from Working pages',
    highlights: [
      ['Stop from the page row', 'Hover or focus a working page to stop its AI browser work. Kudium cancels the owned action and dialogs, releases its pages and leaves other agents running.'],
      ['Keep external AI stopped', 'A stopped external session cannot continue browser actions until you resume access in External AI or approve its request to resume. This controls browser access, not inference in a separate external app.'],
      ['Clear completed work', 'External tool completion, failure and disconnect clear page ownership and activity. Pending website dialogs stay owned until handled or stopped, and delayed cleanup cannot release a replacement session’s pages.'],
    ],
  },
  {
    version: '1.0.39', date: '2026-12-07', title: 'Faster local chat and cleaner model settings',
    highlights: [
      ['Less work before a reply', 'Fresh Ollama greetings use a small request. Other tasks start with a compact tool directory and load complete tool schemas and workflow guides on demand. All tool families remain discoverable across pauses and model changes.'],
      ['Choose an Ollama context window', 'Set Model default, 8K, 16K, 32K or 64K for each local model. The compact model menu puts Thinking, Context window and Manage context in short rows. Smaller windows use less memory and retain less history.'],
      ['Find the page you are viewing', 'Chat can identify the focused tab when All groups is selected and no tab is attached. Discovery respects the selected scope and never substitutes an unrelated tab.'],
      ['Stream local replies', 'Ollama thinking and context settings retain incremental replies, cancellation, tool-call results and usage reporting. Context management preserves full schemas and relevant workflow guides.'],
    ],
  },
  {
    version: '1.0.38', date: '2026-12-06', title: 'Bitwarden and local passkeys',
    highlights: [
      ['A simple Bitwarden setup', 'When no extensions are installed, a compact suggestion in Extensions opens the official Bitwarden listing. Choose the groups where it should run, install it, then sign in to your Bitwarden vault.'],
      ['Passwords and passkeys from your vault', 'Bitwarden verification popups use the correct browser profile and preserve your workspace when closed. Sign-in, unlock, autofill and passkey registration and authentication have been verified with a dedicated test vault.'],
      ['Device-local passkeys on your Mac', 'Compatible Macs can use Touch ID with a dedicated provisioned Keychain group. These passkeys are local to the device. iCloud Keychain browser approval remains pending.'],
      ['Recent tabs that fill the panel', 'The Recent list uses the full panel height, keeping cached previews and the shared tab context menu.'],
      ['Clearer verification email errors', 'Waiting for an email now reports mailbox read failures accurately, so connection errors do not appear as missing messages.'],
    ],
  },
  {
    version: '1.0.37', date: '2026-12-06', title: 'Flexible panels and recent tabs',
    highlights: [
      ['Arrange panels your way', 'Drag panel headers to the left, right, top or bottom. One compact options menu combines docking, panel layout and window controls. Single-panel mode keeps the same position and size when switching between tools.'],
      ['Recent tabs with previews', 'Choose Recent tabs in the custom panel picker to follow recently visited tabs, see cached page previews and return with one click. Right-click a row for the same tab actions available elsewhere.'],
      ['Cleaner tab groups', 'Consistent row heights, spacing, group backgrounds and hover actions give tab titles more room. Search results can reveal a tab in its group, and Collapse Groups collapses groups while keeping items visible.'],
      ['Steadier tab navigation', 'Closing or unloading a tab returns to the next recent tab where available. Unloading a whole space shows the default page, and adding a nested blank tab focuses the address bar.'],
      ['Reliable space dragging', 'A reserved drag area keeps space headers draggable while search, buttons and group drop targets remain interactive. Native regression checks now protect this behavior in every release.'],
    ],
  },
  {
    version: '1.0.36', date: '2026-12-05', title: 'Compact Developer tools and website storage',
    highlights: [
      ['Review pull requests in Developer', 'A dedicated pull request tab brings lists, details and failed checks into the workspace. Open the pull request in your browser from either view, and reach branch and repository actions beside your project.'],
      ['More room for your code', 'Cleaner Git, file and terminal headers reduce repeated controls. Resize the commit message, follow committing and pushing beside the footer buttons, or stop an operation while preserving any commit already saved locally.'],
      ['Manage website storage', 'Open Storage from Settings or the app menu. Progressive background measurements show website data separately from shared profile files and HTTP cache, with search and scoped cache or data clearing.'],
      ['Open local documents', 'Local HTML and PDF files can open in browser tabs through system file associations, using existing local file access protections.'],
      ['Clearer assistant and connection activity', 'Improved AI activity, remote sessions, group access, Apple local-model handling, account sync and connection management make ongoing work easier to follow.'],
      ['Steadier everyday navigation', 'Holding Control with Ctrl+Tab reliably opens recent tabs, while quick presses switch directly. Address hover reveals the path without shifting the hostname, and copying includes the complete URL. Downloads and file navigation also receive reliability improvements.'],
    ],
  },
  {
    version: '1.0.35', date: '2026-12-05', title: 'Stable hook panels and a better start page',
    highlights: [
      ['A start page that fits your space', 'A quieter landscape, clock and compact shortcuts blend with the space accent. Group tabs appear as shortcuts when available, with their cached website icons.'],
      ['Search in the current tab', 'Enter and Go use your selected search engine, including custom engines, and replace the blank tab with results. Split panes navigate their own tab.'],
      ['Standard website fullscreen', 'Website fullscreen no longer asks for redundant permission or expands the entire browser window. The page fills the content area, with Escape to exit and explicit website blocks respected.'],
      ['Add nested tabs directly', 'A quiet plus control on parent tabs creates a new child in the same group. Nested tabs and their expanded state remain saved across restarts.'],
      ['Panels that stay in place', 'Page hooks share one stable panel area. Each tab keeps its own panel views and selection, and matching page transitions retain the previous content while the hook updates it. Background updates do not expand the sidebar; stale page actions are blocked during navigation.'],
      ['Copy without interruptions', 'Writing copied text to the clipboard no longer opens a website permission dialog. Clipboard reading remains separately protected.'],
      ['More useful password suggestions', 'Browse existing passwords from Personal Data, including on signup forms. Related subdomains appear as optional choices with their source website; exact matches stay first. Clicking an already focused field reopens suggestions, and saving ends with Done.'],
    ],
  },
  {
    version: '1.0.34', date: '2026-12-04', title: 'Smoother project tools and nested tabs',
    highlights: [
      ['A clearer tab hierarchy', 'Links opened from a tab can appear together beneath it at one level. Move tabs into or out of the branch, restore the layout after restarting, and sync the hierarchy across computers. Quiet containers and matching hover controls keep the sidebar clean.'],
      ['More flexible project files', 'The project, alias, filename and actions share one compact toolbar. Resize the directory and editor without losing your draft; narrow panels stack the panes and remember your chosen proportion. Jump to Source reveals the selected file in the tree.'],
      ['Faster Git review', 'Discover nested repositories and worktrees under one Staged and Unstaged tree, with collapsed repository groups, progressive background loading and faster retained diff previews. Existing results remain visible while additional repositories load. Local file access errors are clearer.'],
      ['More consistent website icons', 'New tabs reuse cached icons from the same origin and login profile. Missing icons use readable domain marks and a tint from the space appearance while the real icon loads.'],
      ['Safer forms and native callbacks', 'Fixes a certificate callback crash affecting Microsoft Teams events. Explicit form actions support HTTP websites, including local development pages, while retaining exact-origin and profile checks. Full AI access avoids redundant upload approval dialogs.'],
      ['One workspace file', 'Group exports and linked projects now share kudium.workspace.json. Import or drag the file, or its project folder, into a space. Relative project paths are reviewed, hooks remain disabled until enabled, and older group exports still import.'],
      ['Quieter navigation', 'Hovering the address bar reveals the complete URL with a muted path. Improved empty-header drag regions and a focused start page make everyday browsing smoother.'],
    ],
  },
  {
    version: '1.0.33', date: '2026-12-03', title: 'Developer Git tools, concurrent AI and persistent appearances',
    highlights: [
      ['Review and commit changes', 'Stage and unstage files, review resizable unified or side-by-side diffs, amend commits, generate a commit message with your selected AI, and commit or push from Developer. File context menus connect source previews, patches and Git actions.'],
      ['A compact Developer workspace', 'Files opens first for linked projects. The compact tool rail keeps Pages, Git and project links close, opens the built-in terminal directly, and supports duplicated terminal tabs.'],
      ['Work with AI across tabs', 'Independent internal conversations and external AI sessions can work on multiple tabs. The Chat activity list reuses cached previews and focuses the matching tab and internal conversation. Permitted file tools support AI downloads and uploads.'],
      ['Continue on another computer', 'Account sync restores spaces, groups, collections and open tabs. Credentials, local website sessions and machine-specific project paths remain protected. Stable tab and group references help people and MCP clients locate their saved targets.'],
      ['Keep your workspace appearance', 'Browser and space backgrounds persist across navigation and restart. Compact controls support gradients and images, and the shared Hook Editor includes a reviewed, sandboxed Workspace stage that runs independently of webpage loads.'],
      ['Quieter everyday interactions', 'Website permission choices are remembered per origin and profile, duplicate requests share one prompt, and ordinary email links open in the browser. Cleaner tab menus, collection-prefixed AI aliases and header dragging improve everyday controls.'],
    ],
  },
  {
    version: '1.0.32', date: '2026-12-01', title: 'Focus, a guided start and Today reminders',
    highlights: [
      ['Focus your workspace', 'Focus selected groups or collections to hide unrelated groups and favorites. Add more groups to Focus or return to the full workspace without closing tabs. Footer Quick access brings creation actions and recent open tabs together.'],
      ['Take a tour', 'An optional five-page first-launch tour introduces the workspace, everyday tools, Developer, External AI and setup preferences. Replay it from Browser options or the start page with Take a tour.'],
      ['Remember Today tasks', 'Enable Today task reminders in Activity settings and choose your hours, days and interval. Open, Done and Snooze use your saved tasks; reminders stay quiet while inactive and skip protected or unavailable content.'],
      ['Clearer text and steadier panels', 'Refreshed typography respects saved text sizes. Narrow panel headers keep More and Close accessible, undocking preserves content and drafts, and tooltips dismiss when the app loses focus.'],
      ['Safer AI access', 'Bounded note and todo reads respect existing AI opt-ins and group access. External MCP access requests provide a browser review link and explicit pending, approved, declined or cancelled states; stale approvals cannot grant access.'],
    ],
  },
  {
    version: '1.0.31', date: '2026-11-29', title: 'Shared tab previews and hover cards',
    highlights: [
      ['Preview tabs on hover', 'Enable Preview tabs on hover in Appearance preferences to see cached page previews beside vertical tabs or below horizontal tabs. The setting is off by default and works independently of horizontal thumbnail cards.'],
      ['One cache across tab views', 'Horizontal tabs, hover previews and the Ctrl+Tab recent-tab switcher share bounded, in-memory screenshots. Opening recent tabs no longer captures hidden pages; hovering never activates or wakes a sleeping tab.'],
      ['Quiet, responsive hover cards', 'A short hover delay avoids flashing previews while moving across tabs. Cards dismiss on interaction, respect locked groups, preserve multi-tab group popups and appear over native webpages.'],
    ],
  },
  {
    version: '1.0.30', date: '2026-11-29', title: 'Sidebar widgets, appearances and tab previews',
    highlights: [
      ['Make the sidebar yours', 'Hooks can customize the app frame and panels, animate pets and canvas scenes, or render sandboxed calendar and timezone widgets across the sidebar. Browser controls restore access to tabs, search and favorites.'],
      ['Preview horizontal tabs', 'Enable thumbnail previews in Preferences. Bounded, cached snapshots show the last page state without continuously capturing every tab. The new-tab target matches the preview row height.'],
      ['Keep website sessions when moving tabs', 'Moving a tab to another group can copy its cookies and supported session data when the destination has no existing website session. Existing destination sessions and group isolation are preserved.'],
      ['Safer shutdown and storage', 'Additional fixes handle destroyed native objects, late callbacks, native space gestures and Electron console events. Browser toasts warn when storage failures or low device space can prevent saving.'],
      ['Cleaner everyday controls', 'Navigation stays beside the horizontal tabs. Space search reveals Add tab, Add group and clear controls on interaction. Open-link and open-image menu actions come first, and hook examples are searchable.'],
      ['Freshly enabled hooks run', 'The Developer Run action reloads the current webpage so newly enabled hooks execute. Decorations stay visible through unrelated popups, and panel appearances cover their full containers.'],
    ],
  },
  {
    version: '1.0.29', date: '2026-11-28', title: 'Safer shutdowns and a refreshed browser engine',
    highlights: [
      ['Safer closing and update restarts', 'Fixes destroyed-object errors when closing tabs, closing the browser, or restarting to install an update. Window cleanup and AI page logging safely handle native objects being destroyed.'],
      ['More dependable panel cleanup', 'Sidebar hover, extension panels, email detection and Developer Tools release their listeners and views safely. Closing an inspector restores the page and allows it to reopen in the supported dock positions.'],
      ['Dialogs that close cleanly', 'Late loading, readiness and input callbacks are ignored after dialogs and Hook Editors close. Already-closed hook test windows are handled safely.'],
      ['Updated browser engine', 'Electron 45.5.0 with Chromium 156.0.8078.109 includes upstream fixes for renderer crashes and aborted dialogs. This release also updates HTML sanitization, routing and folder-tree dependencies.'],
    ],
  },
  {
    version: '1.0.28', date: '2026-11-27', title: 'Independent panels and smoother browser controls',
    highlights: [
      ['Keep multiple panels open', 'Open Chat, Developer, Email and other panels together in opening order. Resize neighboring panels, dock each one beside or below the webpage, and restore your layout after restart.'],
      ['Readable narrow headers', 'Secondary panel actions move into a More menu as space gets tight. Resizing keeps headers aligned and preserves panel content.'],
      ['A cleaner compact sidebar', 'Folders and collections appear as icon stacks with shared previews. Improved icon sizes, alignment and suggestion rows keep the compact rail tidy; the hidden sidebar reveals from a slimmer left frame.'],
      ['Smoother popups and autofill', 'Popups open more smoothly over webpages. Autofill remembers dragged positions relative to the input, keeps suggestions clear of the field, and hides redundant trigger buttons when focus suggestions are enabled.'],
      ['Portable project workspaces', 'Improved project linking, workspace import and restoration, saved terminal tabs and working directories, and file drops make Developer work easier to resume. Saved commands are not replayed automatically.'],
      ['Simpler cloud connections', 'Account-based relay pairing and quick-tunnel setup provide clearer connection states while keeping credentials protected.'],
    ],
  },
  {
    version: '1.0.27', date: '2026-11-27', title: 'Email identities, Today todos, and better AI workflows',
    highlights: [
      ['Email accounts and aliases', 'Connect multiple inboxes and forwarding-alias accounts, or associate a signed-in browser inbox with a group. The assistant can reuse aliases, fill sign-up forms, and read matching verification messages from a configured inbox.'],
      ['Today todos', 'Organize tasks in shared or group todo lists, choose dates, reorder Today, and work through the sidebar suggestion queue. Ask the assistant to add tasks to Today using the same encrypted task storage.'],
      ['Offline page translation', 'Translate supported languages with downloaded local language packs. Restore the original page and choose translation preferences for websites.'],
      ['More capable AI workflows', 'Improved tool discovery, bounded page observations, reusable browser flows, and local model controls help the assistant carry out requested work.'],
      ['Quieter browser controls', 'Lazy context menus, retained panel and editor state, more reliable tab and group movement, and compact single-line link previews improve everyday browsing.'],
    ],
  },
  {
    version: '1.0.26', date: '2026-11-25', title: 'Flexible panels and smarter address suggestions',
    highlights: [
      ['Dock panels your way', 'Move AI, Developer, hooks and other panels to the right or bottom using the compact header control. Resize the dock without losing panel content; placement and dimensions are remembered.'],
      ['More useful address suggestions', 'Find open tabs, history and search engines as you type. Compact horizontal suggestions include Chat with AI and access to command actions.'],
      ['Page Developer Tools', 'Open the inspector with Command–Option–I. Dock it right, bottom, in a separate window or in the shared panel, with resizing and stable page geometry when switching positions.'],
      ['Cleaner workspace controls', 'Space rows use the available width and reveal actions on hover. Preferences have better-sized inputs, a separate start-page preview and softer update buttons.'],
    ],
  },
  {
    version: '1.0.25', date: '2026-11-25', title: 'Faster hook access and panel history',
    highlights: [
      ['Clearer hook installation', 'Choose On matching websites to start immediately, or Only where I enable it (Auto) to opt in separately on each website. Compact, aligned controls explain both choices.'],
      ['Run hooks on the page you are viewing', 'The panel picker resolves the live current website. Enable here and run activates a website-disabled hook locally; globally disabled hooks and wildcard exclusions keep their restrictions.'],
      ['Return to previous panels', 'Back and Forward retain panel views, drafts and scroll positions. Controls hide when there is no history and keep stable sizing during navigation.'],
      ['Copy hooks your way', 'Duplicate hooks, copy global hooks to the local section, or copy local hooks to global hooks. Each copy has independent hook and action identities.'],
      ['Find your latest work', 'Developer lists sort active hooks first, then by saved edit time, including the default hook. Opening the editor selects the first sorted hook unless you requested a specific one.'],
    ],
  },
  {
    version: '1.0.24', date: '2026-11-25', title: 'Global hooks, a cleaner workspace, and clearer update feedback',
    highlights: [
      ['Run global hooks from your panel', 'Find global hooks in the panel picker, run them on the current page, or open their settings. Auto mode lets each website opt in; global disable still applies everywhere. Installed hooks can update in place, and installation remembers your selected group.'],
      ['More room for your work', 'Global and website hook editors share compact footer controls. Enable and Auto changes save immediately. Hooks can retain panel state locally and connect panel inputs and navigation to the page.'],
      ['Organize and save energy', 'Unload a group, other groups, or every group in a space; folders collapse and the toast reports how many tabs were unloaded. Drag footer space icons to reorder spaces and customize sidebar text size and backgrounds.'],
      ['A welcoming start page', 'The local welcome guide includes Dock and OS setup actions, with a cleaner footer and compact feature recommendations. Preview your Start page in Preferences, or choose a blank page or custom URL.'],
      ['Know when your update is restarting', 'Restarting for an update immediately shows progress and prevents duplicate clicks. If installation fails, the browser restores a retry action.'],
    ],
  },
  {
    version: '1.0.23', date: '2026-11-25', title: 'Panels that stay visible and easier hook discovery',
    highlights: [
      ['Keep your panel in view', 'Dialogs preserve a picture of the panel underneath and restore the same live content when closed. Unrelated popups and resizing leave the panel visible. Switching groups follows your selected tab without letting a pinned panel take over navigation.'],
      ['Make hooks work your way', 'New hooks are enabled by default and switches save immediately. Global hooks can be disabled for individual websites; global disable and removal still apply throughout their scope. Hook editors include hover-to-copy controls.'],
      ['Discover more without losing your place', 'Up to three sidebar recommendations introduce useful browser features. Explore hooks opens a new tab, while Later hides recommendations for three days. Drag collections within a space to save their order.'],
      ['See hooks before installing', 'Marketplace images use compact thumbnails and a picture viewer. Returning from the marketplace reveals the hook installer, and failed hooks report their errors without automatic alert sounds.'],
      ['Clearer account screens', 'Updated sign-in and recovery pages make errors and email verification confirmation easier to see.'],
    ],
  },
  {
    version: '1.0.22', date: '2026-11-24', title: 'Dependable panels, compact alerts, and more useful hooks',
    highlights: [
      ['Panels keep your work', 'Sidebar pages retain their content through popups and reopening, while hidden panels pause unnecessary work. Project-file dragging and browser controls are more dependable.'],
      ['Compact alerts with useful actions', 'Stacked browser toasts include countdowns, custom durations and Dismiss all. Low-battery alerts offer Save energy and can be disabled in Preferences → Performance. Activity customization can enable toasts that mark activities read when dismissed or acted on.'],
      ['More useful lifecycle hooks', 'Hooks can read battery, power, appearance, local connectivity and locale status. Shared system listeners clean up when hooks stop. A battery/toast example and illustrated guide explain the APIs.'],
      ['Cleaner hook editing and navigation', 'Examples are easier to find, Actions editors use the available height, and compact overlays keep stage navigation clear. Horizontal tabs show overflow fades and selection scrolling stays inside the tab strip.'],
      ['Local AI and autofill fixes', 'Improved Apple local-model context budgets and login intent checks, clearer autofill choices, better dropdown placement and multi-step login handling. Native passkey approval remains pending.'],
    ],
    screenshots: [
      {asset:'toast-stack',alt:'Info, warning and success browser toasts over fictional Atlas Studio content.',caption:'Production toast controls with a countdown, Dismiss all and an optional action. Renderer capture does not reproduce system backdrop blur.'},
      {asset:'toast-error',alt:'An error toast with a Try again action.',caption:'An error alert with its own action and countdown.'},
    ],
  },
  {
    version: '1.0.21', date: '2026-11-22', title: 'Clearer assistant activity and smarter form filling',
    highlights: [
      ['Stay in control of assistant tasks', 'Clearer on-page activity shows what the assistant is doing. Take control when you need to, then resume from the page banner. Requests for your input are easier to notice.'],
      ['Smarter saved-data filling', 'The assistant can find matching saved logins and form data, keeping protected values out of its context and using local authentication when required. Ask first mode retains action review.'],
      ['More dependable Apple local AI', 'Improved context management and recovery help the local assistant work within its model limits while retaining completed-action receipts.'],
    ],
  },
  {
    version: '1.0.20', date: '2026-11-21', title: 'Automatic update checks restored',
    highlights: [
      ['Update checks work again', 'This release restores automatic update checking on Apple Silicon and Intel Macs. It also includes the sign-in, autofill, and workspace improvements from 1.0.19.'],
      ['One manual installation for affected users', 'Versions 1.0.18 and 1.0.19 cannot check for updates, and their update button is disabled. Download the latest stable version from the Download page, quit Kudium Browser, replace it in Applications, and reopen it. This one-time installation restores update checks.'],
    ],
  },
  {
    version: '1.0.19', date: '2026-11-21', title: 'Smoother sign-in, more precise autofill, and workspace refinements',
    highlights: [
      ['Improved website sign-in', 'Better saved-login detection and optional automatic sign-in, including multi-step login flows and authentication before using protected credentials.'],
      ['Suggestions when you need them', 'Autofill suggestions can appear when a field receives focus, with a separate setting to keep the manual picker. Saved website accounts take priority over browser-wide profiles.'],
      ['Fill a field or a form', 'Choosing a saved value fills the focused field. Form-fill controls remain available for filling matching fields together. Personal Data preferences and website and group storage have also been refined.'],
      ['More reliable picture-in-picture', 'Automatic picture-in-picture handles switching tabs or windows more reliably, with improved playback-state detection.'],
      ['Workspace polish', 'Refinements for tabs, groups, collections, colors, and assistant activity.'],
      ['Update recovery', 'Automatic updates are unavailable in this version. Install 1.0.20 or later manually to restore update checks.'],
    ],
  },
  {
    version: '1.0.18', date: '2026-11-20', title: 'Google sign-in, privacy protection, and smarter navigation',
    highlights: [
      ['Google sign-in compatibility', 'Improved Google sign-in compatibility using the browser’s actual Chromium identity.'],
      ['Ad and tracker protection', 'Built-in EasyList and EasyPrivacy protection includes offline rules, cached updates, status, and controls for individual websites.'],
      ['Route external links', 'Choose ordered rules that open external links in your preferred spaces and groups, with a preview in Preferences.'],
      ['Copy cleaner links', 'Copy clean page and link URLs from context menus or Command/Control+Shift+C while preserving signed links and other query values.'],
      ['Automatic picture-in-picture', 'Optionally keep a playing video visible when leaving its tab, with cleanup on return and support for manually opened players.'],
      ['Diagnostics by choice', 'Usage and diagnostics default to off and require explicit opt-in on upgrade.'],
      ['Update recovery', 'Automatic updates are unavailable in this version. Install 1.0.20 or later manually to restore update checks.'],
    ],
  },
  {
    version: '1.0.17', date: '2026-11-16', title: 'A cleaner workspace, dependable project tools, and resource controls',
    highlights: [
      ['Refined spaces and favorites', 'Compact favorites with subtle depth, website-colored active borders, clearer group containment, and a space search that preserves favorites and filters matching tabs.'],
      ['Reliable folder drops', 'Drop a folder into Developer to link the current group and open its terminal. Sidebar drops reuse the Create group editor and save the name, pages, selected space, and project folder.'],
      ['Task Manager', 'Inspect live CPU and memory, filter and sort activities, and use row actions to stop pages, close tabs, or force-end eligible processes.'],
      ['Notes that stay readable', 'Wrapped titles, a separate visual/Markdown view control, quieter settings, production editor loading fixes, and local recovery for failed panels.'],
      ['Better everyday browsing', 'Fast recent-tab switching, latest-chat scrolling, compact space controls, improved website color detection and caching, and browser identity based on the actual runtime.'],
      ['More useful autofill', 'Whole-form filling includes saved email fields, empty autofill actions stay hidden, and browsing saved data can fall back from a website to group and shared records.'],
    ],
    screenshots: [
      { asset: 'space-search', alt: 'Find matching tabs in a real website workspace.', caption: 'Real public websites, filtered by space search.' },
      { asset: 'notes-workspace', alt: 'Atlas Studio launch note in the updated editor.', caption: 'A fictional Atlas Studio checklist in the real visual editor.' },
      { asset: 'task-manager', alt: 'Live resource metrics in Task Manager.', caption: 'Actual browser processes and page resource measurements.' },
    ],
  },
  {
    version: '1.0.15',
    date: '2026-11-15',
    title: 'Quieter sync and smarter media controls',
    highlights: [
      ['Smarter music controls', 'Sidebar controls distinguish sustained playback from muted loops and brief website effects, with cached media detection that reduces background work.'],
      ['More efficient account sync', 'Changed browsing data syncs promptly while remote checks slow down when idle. Unchanged saved data avoids repeated reads, and failed uploads retry with increasing delays.'],
      ['Simpler agent reconnects', 'Connecting Hermes or OpenClaw refreshes the browser connection and removes duplicate local entries, including the previous Touchbox name.'],
      ['Recognizable hook publishers', 'Marketplace packages support unique publisher usernames, shown in install previews when provided by the marketplace.'],
      ['Optional form tools', 'Unchanged bundled Form tools are retired; customized and installed hooks are preserved. Install the optional Form tools package from the marketplace to keep these actions.'],
    ],
  },
  {
    version: '1.0.14',
    date: '2026-11-15',
    title: 'Personal data across your devices',
    highlights: [
      ['Sync personal data', 'Enable Personal details, forms & documents in Sync settings, then unlock and sync saved information from your groups, including logins and attached documents.'],
      ['Choose where to save', 'The personal data editor lets you save an item browser-wide or in a specific group, including customizations of shared items.'],
      ['Clearer saved fields', 'Choosing a field type now supplies a matching name when the field is unnamed, making saved personal data easier to recognize.'],
    ],
  },
  {
    version: '1.0.13',
    date: '2026-11-14',
    title: 'Music controls that stay within reach',
    highlights: [
      ['Music in your sidebar', 'A compact floating player above the space footer lets you pause, resume and mute background media. The website icon shows an animated sound indicator, and clicking the player or icon returns you to its tab.'],
      ['A steadier player', 'The player hides when you return to the music tab and stays steady during quick tab switches. Dismiss it until your next visit to the source tab.'],
      ['More room for spaces', 'The add-space button appears when you hover over the footer, leaving more room for your spaces the rest of the time.'],
      ['Browser reliability improvements', 'Updated dependencies and fixes improve autofill matching, update handling and developer tools.'],
    ],
  },
  {
    version: '1.0.11',
    date: '2026-11-14',
    title: 'More flexible autofill and a smoother browser',
    highlights: [
      ['Choose your saved values', 'Personal Data now offers Browse saved data even when a field has no suggested matches. Search profiles, field names and values, then choose a value to fill just the focused field.'],
      ['More reliable website icons', 'Improved favicon discovery, decoding and fallbacks help website icons appear consistently in tabs, the tab switcher and Activity.'],
      ['Clearer active groups and loading', 'Collapsed folder-style tab groups use a subtle background to show the active group. Late-loading embedded content no longer makes a loaded page look as though it is reloading.'],
      ['Better developer tools and hooks', 'Improved code suggestions, hook authoring and marketplace tools make it easier to build and manage website enhancements.'],
      ['Browser reliability improvements', 'Updates to extension compatibility, private browsing, assistant context and account sync improve everyday browsing.'],
    ],
  },
  {
    version: '1.0.10',
    date: '2026-11-13',
    title: 'Hooks with actions and a more capable assistant',
    screenshots: [
      { asset: 'site-hooks-light', alt: 'Atlas Studio website hook editor with saved script and run output', caption: 'Edit and run website hooks from the developer workspace.' },
      { asset: 'ai-context', alt: 'Kudium assistant with an unsent draft and Atlas Studio project references', caption: 'Bring browser tabs and project files into an assistant task.' },
    ],
    highlights: [
      ['Hooks with actions', 'Build reusable hooks with editable actions, test them on a website, and manage general hooks from Settings. Form actions can use your saved personal data, with review before submission.'],
      ['Apple local AI', 'Use the Apple local AI provider on supported Macs, with clearer prerequisite guidance and browser context management.'],
      ['A more useful assistant', 'Adjust thinking effort, manage context, and ask AI to help author hooks. Loop guards help tasks recover when progress stalls.'],
      ['Workspace polish', 'Updated space icons and colors, form controls, password authentication, history suggestions and website appearance settings make everyday browsing smoother.'],
      ['One place for release notes', 'The browser’s What’s New button now opens this website page in a new tab in your current group, linking directly to your installed version.'],
    ],
  },
  {
    version: '1.0.9',
    date: '2026-11-12',
    title: 'A hooks marketplace and a smoother workspace',
    highlights: [
      ['Discover and share hooks', 'Browse the public hooks marketplace, search by name or website, and publish your saved hooks with your Kudium account. Install from a link, review the code before saving, and choose a group or All groups for general hooks. Imports stay disabled until you enable them, and updates require your review.'],
      ['A clearer developer workspace', 'Get Hooks and Publish are now easy to find. The hook editor and publishing forms fit smaller windows, with actions kept within reach. Linked projects update immediately, terminal URLs open in new tabs, and run scripts can be imported from project files across more languages.'],
      ['A simpler account dashboard', 'The web dashboard has a compact header with My hooks and Publish hook actions. The marketplace supports likes and native comments, and the What’s New page is easier to reach from the website.'],
      ['More capable website hooks', 'Use one Examples picker to try useful page enhancements or insert their code. Save & Run, script history, cleanup on navigation, and JavaScript suggestions make hooks easier to build and maintain. Ask AI to help set up or repair a hook, then review its changes.'],
      ['Activity that gets your attention', 'Choose a notification sound, preview it, and optionally enable system banners. Hook-created activity shows its website icon and a shortcut back to the developer tools. Clear all entries from the Activity page.'],
      ['Project files in AI chat', 'Reference a file from its context menu or type / to find skills and files in your group’s linked folder. AI can open project files in browser tabs. The chat header now includes a Developer shortcut, with tidier model and access controls.'],
      ['Better file previews', 'HTML files now have syntax highlighting, including embedded CSS and JavaScript. Toggle line wrapping in the editor and pinch to zoom images and PDFs. Opening a preview keeps the file list steady, and project files use native file dragging.'],
      ['Notes that fit your workspace', 'Filter notes by group from the search-row filter button, and create new notes in the selected group. Pinned lists stay compact, while selecting a note in a narrow panel reveals its editor. Note wrapping is remembered.'],
      ['Make each space your own', 'Set the frame tint and primary accent together or choose them separately in Manage Space. Rename a space, change its icon, and reach workspace preferences from the same dialog. The app remembers your last space, group and tab unless startup settings override them.'],
      ['Polish throughout the browser', 'Downloads animate toward the footer after saving, with a clearer progress ring. Developer page rows show site icons and shorter addresses. A What’s New button appears after an update.'],
    ],
  },
  {
    version: '1.0.7',
    date: '2026-11-11',
    title: 'A cleaner workspace, more useful developer tools',
    highlights: [
      ['Easier groups', 'Create a group beside Add tab, paste a list of website URLs, and choose Folder or Stack from visual examples.'],
      ['Preview more project files', 'View images, PDFs, video, audio, Markdown, CSV, TSV and JSON. Open files as browser tabs, or run a configured folder script in the built-in terminal.'],
      ['Useful website hooks', 'Try dark mode, accent colors, auto-scroll, image URL labels and other ready-to-use examples. Pages with hooks now stay in sync across the developer interface.'],
      ['Activity you can trace', 'Click the Page hook badge to return to the triggering hook. Disable it from the activity action buttons on hover.'],
      ['Small improvements throughout', 'Search with AI from Find on page, use the browser options menu, and enjoy tidier tab previews and full-height AI chat history.'],
    ],
  },
] as const;
