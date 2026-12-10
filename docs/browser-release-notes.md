Shared extension accounts, password generation and steadier AI.

- Extensions default to All groups, sharing account and settings storage across groups and retaining persistent data after restart. This group keeps separate extension data. Website sign-in data remains scoped to its group, and vault unlock follows the password manager's settings.
- Bitwarden uses a retained, resizable panel. Improved extension context discovery helps verification dialogs find their panel, and passkey failure messages are shorter and clearer.
- Form context menus offer Generate password, filling a password field or copying a generated password when no field is available. Web pages displayed in panels use the shared browser context menu with the same target and scope protections.
- AI context management is automatic, with bounded request budgets that preserve protected instructions and completed actions. Model controls offer Auto or supported context window sizes, plus group context permissions per AI session.
- Rich responses gain bounded formatting recovery and a readable fallback when supported interactive content cannot be rendered.
- External AI settings show active connections and their group scope, with clearer local and tunnel connection controls.

Bitwarden desktop biometric unlock has not been verified end to end in Kudium. Cross-group passkey completion with an unlocked personal vault remains unverified; this release does not claim complete support for every Bitwarden feature.

Versions 1.0.18 and 1.0.19 require one manual installation of 1.0.20 or later to restore update checks.
