Cleaner Autofill, more chat engines and steadier browser automation.

- Autofill deduplicates identical form data across groups in both the popup and panel, keeping the current group's copy first. Different usernames, passwords, field values and mappings remain separate, and saved records are preserved.
- The popup stays at least 4px clear of its target input, repositions on page layout and transform changes, and closes when no safe space remains. The compact Fill form text action is available on hover and keyboard focus.
- The chat model picker offers Direct API, OpenCode and a compatible T3 Code engine. External engines require their own installation and provider sign-in, and use Kudium's existing scopes, permissions, action ownership and Stop controls.
- AI form operations verify the requested fields, uploads support controller-scoped private file data, and pending native reviews retain the original execution. Activity and permission feedback are clearer.
- Cloud relay authorizations use PostgreSQL storage and connection errors explain when reauthorization or reconnection is needed. Existing lost authorizations may need one new pairing.
- Bitwarden panel compatibility follows its installed package layout. Group menus have cleaner spacing, and developer diffs include surrounding file content with improved scrolling and formatting previews.

T3 Code requires a build with the checked shared and project-scoped MCP capabilities. Deterministic engine fixtures do not verify every paid provider or live account workflow. Device-local passkeys remain separate from iCloud browser approval.

Versions 1.0.18 and 1.0.19 require one manual installation of 1.0.20 or later to restore update checks.
