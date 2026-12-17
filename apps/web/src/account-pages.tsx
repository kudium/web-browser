import {
  AppWindow,
  ChevronLeft,
  Cloud,
  Code2,
  FileText,
  KeyRound,
  LockKeyhole,
  MailCheck,
  MonitorSmartphone,
  NotebookText,
  RotateCw,
  Search,
  TextCursorInput,
  Trash2,
  UserRound,
} from "lucide-react";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button, Field, FormGroup, Input, PageHeading, Select } from "./components/web-ui";
import { assetVersion, Layout } from "./pages";

const asset = (file: string, served = file) => `/assets/${served}?v=${assetVersion(file)}`;
const stylesheet = asset("account.css");
const authScript = asset("auth.js");
const passkeyScript = asset("passkeys.ts", "passkeys.js");
const sessionsScript = asset("sessions.js");
const relayScript = asset("account-relay.js");
const dataScript = asset("account-data.js");
const deviceScript = asset("device.js");
const render = (page: ReactNode) => "<!doctype html>" + renderToStaticMarkup(page);

const support = <a href="mailto:hello@kudium.com">hello@kudium.com</a>;
const googleMark = <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.9h11a9.4 9.4 0 0 1-4.1 6.2v5.2h6.7c3.9-3.6 6-8.8 6-15.2Z"/><path fill="#34A853" d="M24 44c5.5 0 10.2-1.8 13.6-4.3l-6.7-5.2c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.7v5.3A20.5 20.5 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 28a12.3 12.3 0 0 1 0-8V14.7H5.7a20 20 0 0 0 0 18.6Z"/><path fill="#EA4335" d="M24 11.6c3 0 5.6 1 7.7 3l5.8-5.8A19.3 19.3 0 0 0 24 4 20.5 20.5 0 0 0 5.7 14.7l6.9 5.3c1.6-4.8 6.1-8.4 11.4-8.4Z"/></svg>;

const authCopy = {
  "sign-in": { title: "Sign in to Kudium", intro: "Use the account that syncs your browser.", submit: "Sign in" },
  "sign-up": { title: "Create your account", intro: "Sync your browser and publish hooks with one account.", submit: "Create account" },
  "forgot-password": { title: "Reset your password", intro: "We’ll email you a link to choose a new one.", submit: "Send reset link" },
  "reset-password": { title: "Choose a new password", intro: "Use at least 12 characters.", submit: "Save password" },
};

export function authPage(
  page: "sign-in" | "sign-up" | "forgot-password" | "reset-password",
  configured: boolean,
  mailEnabled: boolean,
  googleEnabled = false
) {
  const signup = page === "sign-up",
    reset = page === "reset-password",
    forgot = page === "forgot-password",
    entry = !forgot && !reset;
  const copy = authCopy[page];
  const available = configured && (entry || mailEnabled);
  return render(
    <Layout privatePage title={copy.title} stylesheet={stylesheet}>
      <main className="auth">
        <div className="auth-panel" data-auth-entry>
          <h1>{copy.title}</h1>
          {available ? (
            <>
              <p className="auth-intro">{copy.intro}</p>
              {entry && <>
                <div className="auth-alternatives">
                  {googleEnabled && <Button type="button" data-google-sign-in>{googleMark}Continue with Google</Button>}
                  <Button type="button" data-passkey-sign-in><KeyRound size={18} strokeWidth={1.75} />Sign in with a passkey</Button>
                </div>
                <p className="auth-divider">or</p>
              </>}
              <form data-auth-form={page}>
                {signup && <Field label="Your name"><Input name="name" autoComplete="name" required maxLength={100} /></Field>}
                {!reset && <Field label="Email address"><Input name="email" type="email" autoComplete={signup ? "email" : "username webauthn"} required maxLength={254} /></Field>}
                {!forgot && (
                  <Field
                    label={reset ? "New password" : "Password"}
                    hint={signup && `At least 12 characters.${mailEnabled ? " We’ll email you a link to verify your address." : ""}`}
                  >
                    <Input name="password" type="password" autoComplete={signup || reset ? "new-password" : "current-password"} required minLength={12} maxLength={128} />
                  </Field>
                )}
                <Button primary>{copy.submit}</Button>
                <p className="account-feedback" data-auth-message role="status" aria-live="polite" aria-atomic="true" />
              </form>
            </>
          ) : (
            <p className="auth-intro" role="status">
              {configured
                ? <>Email recovery is not available yet. Contact {support} for help.</>
                : "Account service is not configured yet."}
            </p>
          )}
          <div className="auth-links">
            {mailEnabled && page === "sign-in" && <a href="/forgot-password">Forgot your password?</a>}
            {signup ? <p>Already have an account? <a href="/sign-in">Sign in</a></p>
              : forgot || reset ? <a href="/sign-in">Back to sign in</a>
              : <p>New to Kudium? <a href="/sign-up">Create an account</a></p>}
            {entry && <p>Read how we handle your data in our <a href="/privacy">Privacy Policy</a>.</p>}
          </div>
        </div>
        <section className="auth-panel" data-auth-success hidden aria-labelledby="auth-success-title">
          <span className="account-mark"><MailCheck size={28} strokeWidth={1.5} /></span>
          <h2 id="auth-success-title" tabIndex={-1}>Check your inbox</h2>
          <p className="auth-intro" data-auth-success-description />
          <p className="auth-hint">Can’t find it? Check your spam folder.</p>
          <Button asChild primary><a href="/sign-in">Continue to sign in</a></Button>
          <Button type="button" data-auth-back>Use a different email</Button>
        </section>
      </main>
      <script src={authScript} defer />
      <script src={passkeyScript} type="module" />
    </Layout>
  );
}

/** One setting per form, so each saves and reports on its own. */
function SettingsForm({ kind, title, description, submit, children }: { kind: string; title: string; description?: string; submit: string; children: ReactNode }) {
  return <form data-account-form={kind}>
    <FormGroup title={title} description={description}>
      {children}
      <div className="account-form-actions"><Button>{submit}</Button><p className="account-feedback" data-form-message role="status" aria-live="polite" /></div>
    </FormGroup>
  </form>;
}

export function accountSettingsPage(name: string, email: string, mailEnabled: boolean, hasPassword: boolean, username = "") {
  return render(
    <Layout privatePage title="Account settings" stylesheet={stylesheet}>
      <main className="account account-settings">
        <a className="account-back" href="/account"><ChevronLeft size={16} />Workspace</a>
        <PageHeading title="Account settings" description={email} />
        <SettingsForm kind="profile" title="Profile" submit="Save profile">
          <Field label="Your name"><Input name="name" defaultValue={name} autoComplete="name" required maxLength={100} /></Field>
        </SettingsForm>
        <SettingsForm kind="publisher" title="Publisher username" description="Shown as @username on your hooks and comments." submit="Save username">
          <Field label="Username" hint="3–30 letters, numbers or underscores, starting with a letter.">
            <Input name="username" defaultValue={username} autoComplete="username" required minLength={3} maxLength={30} pattern="[A-Za-z][A-Za-z0-9_]{2,29}" />
          </Field>
        </SettingsForm>
        {mailEnabled ? (
          <SettingsForm kind="email" title="Email address" description="Confirm from your current inbox first, then verify the new address." submit="Change email">
            <Field label="New email address"><Input name="email" type="email" autoComplete="email" required maxLength={254} /></Field>
          </SettingsForm>
        ) : (
          <FormGroup title="Email address"><p className="account-note">Email changes are currently unavailable. Contact {support} for help.</p></FormGroup>
        )}
        {hasPassword ? (
          <SettingsForm kind="password" title="Password" description="Changing it signs out your other sessions." submit="Change password">
            <Field label="Current password"><Input name="currentPassword" type="password" autoComplete="current-password" required maxLength={128} /></Field>
            <Field label="New password" hint="At least 12 characters."><Input name="newPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></Field>
            <Field label="Confirm new password"><Input name="confirmPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></Field>
            <p className="account-note">{mailEnabled
              ? <>Forgot your current password? <a href="/forgot-password">Send a reset email</a></>
              : <>Password reset emails are currently unavailable. Contact {support} for help.</>}</p>
          </SettingsForm>
        ) : (
          <FormGroup title="Password"><p className="account-note">You sign in with Google or a passkey. {mailEnabled
            ? <>To add a password, <a href="/forgot-password">send yourself a reset email</a>.</>
            : "Continue using your existing sign-in method."}</p></FormGroup>
        )}
      </main>
      <script src={authScript} defer />
    </Layout>
  );
}

// account-data.js clones these icons for its empty states.
const collections = [
  { id: "notes", label: "Notes", icon: NotebookText },
  { id: "workspace", label: "Apps & tabs", icon: AppWindow },
  { id: "hooks", label: "Page hooks", icon: Code2 },
  { id: "personal", label: "Personal details", icon: UserRound },
  { id: "forms", label: "Saved forms", icon: TextCursorInput },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "passwords", label: "Passwords", icon: KeyRound },
];
const accountViews = [
  { id: "storage", label: "Storage", icon: Cloud },
  { id: "devices", label: "Devices & sign-in", icon: MonitorSmartphone },
];

/** A titled white group of rows on the devices view. */
function DeviceGroup({ id, title, description, aside, children, ...props }: { id: string; title: string; description: string; aside?: ReactNode; children: ReactNode }) {
  return <section className="account-group" aria-labelledby={id} {...props}>
    <div className="account-group-heading"><h3 id={id}>{title}</h3>{aside}</div>
    <p className="account-note">{description}</p>
    {children}
  </section>;
}

interface StorageUsage { usedBytes: number; recordCount: number; quotas: { bytes: number } }
/** Rendered with the page, then refreshed by account-data.js through /api/account-data/usage. */
export function storageSummary(usage: StorageUsage) {
  const capacity = Math.max(0, usage.quotas.bytes);
  const used = Math.max(0, usage.usedBytes);
  const percent = capacity > 0 ? Math.min(100, (used / capacity) * 100) : 0;
  return {
    percent,
    empty: usage.recordCount === 0,
    used: used === 0 ? "0 MB" : used < 1024 * 1024
      ? `${(used / 1024).toFixed(1)} KB` : `${(used / 1024 / 1024).toFixed(1)} MB`,
    capacity: `${(capacity / 1024 / 1024).toLocaleString()} MB`,
    share: `${percent === 0 ? "0" : percent < 1 ? "<1" : Math.round(percent)}% used`,
    records: `${usage.recordCount.toLocaleString()} stored ${usage.recordCount === 1 ? "record" : "records"}`,
  };
}

export function accountPage(name: string, email: string, usage: StorageUsage) {
  const displayName = name.trim();
  const showName = displayName && displayName.toLowerCase() !== email.trim().toLowerCase();
  const storage = storageSummary(usage);
  return render(
    <Layout privatePage title="Account" stylesheet={stylesheet}>
      <main className="account">
        <PageHeading title="Your workspace" description={showName ? `${displayName} · ${email}` : email}>
          <Button asChild size="2"><a href="/account/hooks">My hooks</a></Button>
          <Button asChild size="2"><a href="/account/settings">Settings</a></Button>
          <Button type="button" size="2" data-sign-out>Sign out</Button>
        </PageHeading>
        <p className="account-feedback" data-auth-message role="status" aria-live="polite" />
        <section className="cloud-workspace cloud-nothing" data-account-data aria-label="Your synced data">
          <div className="cloud-sidebar">
            <div className="cloud-mobile-navigation">
              <Select data-workspace-navigation aria-label="Workspace view">
                {[...collections, ...accountViews].map(view => <option key={view.id} value={view.id}>{view.label}</option>)}
              </Select>
            </div>
            <nav className="cloud-navigation" aria-label="Workspace views">
              {collections.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" data-data-category={id} aria-current={id === "notes" ? "page" : undefined}>
                  <Icon size={18} strokeWidth={1.6} />{label}<span data-data-count={id} />
                </button>
              ))}
              <hr />
              {accountViews.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" data-data-category={id} aria-controls={`cloud-${id}`}>
                  <Icon size={18} strokeWidth={1.6} />{label}
                </button>
              ))}
            </nav>
          </div>
          <div className="cloud-content">
            <div className="cloud-toolbar">
              <h2 data-data-heading>Notes</h2>
              <div className="cloud-filters">
                <div className="cloud-source-filter"><Select data-data-source aria-label="Backup source"><option value="all">All devices</option></Select></div>
                <label className="cloud-search"><Search size={16} strokeWidth={1.75} /><input type="search" data-data-search placeholder="Search notes" aria-label="Search notes" maxLength={256} /></label>
              </div>
              <button className="cloud-refresh" type="button" data-data-refresh aria-label="Refresh synced data" title="Refresh"><RotateCw size={17} strokeWidth={1.75} /></button>
              <button className="account-button cloud-delete cloud-clear" type="button" data-data-clear hidden><Trash2 size={16} strokeWidth={1.75} aria-hidden="true" /><span>Clear</span></button>
            </div>
            <p className="cloud-status sr-only" data-data-status role="status" aria-live="polite">Loading your synced data…</p>
            <form data-data-recovery hidden className="account-group cloud-recovery">
              <div><h3>Connect your existing backups</h3><p className="account-note">Enter your recovery key once. Future sign-ins connect automatically.</p></div>
              <Field label="Recovery key"><Input type="password" autoComplete="off" required maxLength={64} /></Field>
              <Button primary>Connect backups</Button>
              <p className="account-feedback" data-error="true" data-recovery-feedback role="status" aria-live="polite" />
            </form>
            <div className="cloud-browser">
              <div className="cloud-list" data-data-list aria-label="Items" aria-busy="true" />
              <section className="cloud-detail" data-data-detail aria-label="Item preview" tabIndex={-1} />
            </div>
            <div id="cloud-storage" data-workspace-panel="storage" hidden className="account-groups">
              <section className="account-group" aria-label="Storage">
                <div className="account-storage-value"><strong data-storage-used>{storage.used}</strong><span>of {storage.capacity} used</span></div>
                {/* The site's CSP blocks inline styles, so the bar is drawn with SVG attributes. */}
                <div className="account-storage-track" role="meter" aria-label="Sync storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={storage.percent} aria-valuetext={`${storage.used} of ${storage.capacity} used`}>
                  <svg width="100%" height="8" aria-hidden="true"><rect width={`${storage.percent}%`} height="8" rx="4" /></svg>
                </div>
                <div className="account-storage-details"><span data-storage-share>{storage.share}</span><span data-storage-records>{storage.records}</span></div>
                <p className="account-note">Encrypted in transit and at rest.</p>
              </section>
              <section className="account-group cloud-clear-all" aria-labelledby="clear-all-heading">
                <div><h3 id="clear-all-heading">Clear all cloud data</h3><p className="account-note">Permanently deletes everything synced to your account. Data in your browser is not affected.</p></div>
                <button type="button" className="account-button cloud-danger" data-clear-all disabled={storage.empty}>Clear all…</button>
                <p className="account-feedback" data-clear-all-feedback role="status" aria-live="polite" />
              </section>
            </div>
            <div id="cloud-devices" data-workspace-panel="devices" hidden className="account-groups">
              <DeviceGroup id="devices-heading" title="Signed-in devices" description="Signing out a device stops future sync. Data already on it stays there." aside={<span className="account-note" data-account-session-count />}>
                <div className="account-session-list" data-account-sessions aria-busy="true"><p className="account-session-status" role="status">Loading your devices…</p></div>
              </DeviceGroup>
              <DeviceGroup id="relay-devices-heading" data-account-relay title="Browser connections" description="Let AI apps reach your browser. Connect in Preferences → External AI, or create a token to pair manually." aside={<button type="button" className="account-button" data-relay-refresh>Refresh</button>}>
                <div data-relay-list className="account-session-list" />
                <form data-relay-create className="account-inline-form"><Field label="Device name"><Input name="name" maxLength={80} placeholder="My Mac" autoComplete="off" required /></Field><Button>Create device token</Button></form>
                <div data-relay-secret hidden className="account-secret">
                  <div className="account-inline-form"><Field label="Device token"><Input data-relay-token type="password" readOnly autoComplete="off" aria-label="Device token" /></Field>
                  <Button type="button" data-relay-copy>Copy</Button><Button type="button" data-relay-done>Done</Button></div>
                  <p className="account-note">Shown once. Paste it into Preferences → External AI → Manual pairing. Never share this token with an AI.</p>
                </div>
                <p data-relay-feedback className="account-feedback" role="status" />
              </DeviceGroup>
              <DeviceGroup id="sign-in-methods-heading" data-sign-in-methods title="Sign-in methods" description="A passkey signs you in with Touch ID, Face ID or your device’s screen lock.">
                <div className="account-session-list" data-passkey-list aria-busy="true" />
                <div className="account-inline-form"><Field label="Passkey name"><Input data-passkey-name maxLength={100} placeholder="My Mac" autoComplete="off" /></Field><Button type="button" data-passkey-add>Create a passkey</Button></div>
                <p data-passkey-message className="account-feedback" role="status" aria-live="polite" />
                <div data-google-link-section hidden className="account-google"><div><strong>Google</strong><p className="account-note">Use the same email as your Kudium account.</p></div><button type="button" className="account-button" data-google-link>Connect Google</button></div>
              </DeviceGroup>
            </div>
            <p className="cloud-footnote"><span data-workspace-footnote>Changes here update a device’s cloud backup. To use them on your desktop, restore it in Preferences → Sync.</span> <a href="/docs#sync">How sync works</a></p>
          </div>
          <dialog className="cloud-dialog" data-clear-dialog aria-labelledby="clear-title" aria-describedby="clear-description">
            <h2 id="clear-title" data-clear-title />
            <p id="clear-description" data-clear-description />
            <div className="cloud-dialog-notes">
              <div><h3>Your browser data is safe</h3><p>Nothing is deleted from Kudium Browser on your devices.</p></div>
              <div><h3>Turn off sync first</h3><p>On each device, open Preferences → Sync and turn off <span data-clear-options />. Otherwise your browser can upload the data again.</p></div>
            </div>
            <p className="account-feedback" data-error="true" data-clear-feedback role="alert" />
            <div className="cloud-dialog-actions">
              <button type="button" className="account-button" data-clear-cancel autoFocus>Cancel</button>
              <button type="button" className="account-button cloud-danger" data-clear-confirm />
            </div>
          </dialog>
          <template data-protected-icon><LockKeyhole size={13} strokeWidth={2} /></template>
        </section>
      </main>
      <script src={authScript} defer />
      <script src={passkeyScript} type="module" />
      <script src={sessionsScript} defer />
      <script src={relayScript} defer />
      <script src={dataScript} defer />
    </Layout>
  );
}

export function devicePage() {
  return render(
    <Layout title="Connect Kudium Browser" privatePage stylesheet={stylesheet}>
      <main className="auth">
        <section className="auth-panel" aria-labelledby="device-title">
          <span className="account-mark"><MonitorSmartphone size={28} strokeWidth={1.5} /></span>
          <h1 id="device-title">Connect your browser</h1>
          <p className="auth-intro">Check that this code matches the one in your browser. Approve only a request you started.</p>
          <strong className="device-code" data-device-code aria-label="Verification code">—</strong>
          <Button type="button" primary data-device-approve disabled>Approve this device</Button>
          <Button type="button" data-device-deny disabled>Cancel</Button>
          <p className="account-feedback" data-device-message role="status" aria-live="polite">Checking request…</p>
          <p className="auth-hint">This signs the browser into your account. You choose what to sync in the app.</p>
        </section>
      </main>
      <script src={deviceScript} defer />
    </Layout>
  );
}
