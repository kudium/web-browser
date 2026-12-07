Bitwarden passwords and passkeys, local Touch ID support and a cleaner setup.

- Install Bitwarden from its official Chrome Web Store listing using a compact suggestion in Extensions when no extensions are installed. Installation follows the selected group scope and the existing permission review.
- Use Bitwarden's own vault for passwords and passkeys. Extension verification popups now open in the correct browser profile, and closing them preserves the workspace window. Real test-vault checks cover sign-in, unlock, autofill, passkey registration, signed authentication and cancellation.
- Enable device-local passkeys on compatible Macs through Touch ID and a dedicated provisioned Keychain group. This is separate from iCloud Keychain, whose Apple browser approval remains pending.
- Give Recent tabs the full panel height while retaining the shared preview and tab context menu.
- Report mailbox read failures accurately when waiting for verification email, instead of treating failed reads as missing mail.
- Validate local passkey provisioning during release preflight and final installer verification, while retaining signing, notarization and updater metadata checks for both Mac architectures.

Versions 1.0.18 and 1.0.19 require one manual installation of 1.0.20 or later to restore update checks.
