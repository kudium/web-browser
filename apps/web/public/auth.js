const form = document.querySelector('[data-auth-form]');
const message = document.querySelector('[data-auth-message]');
function showMessage(text, error = false) {
  if (!message) return;
  message.textContent = text;
  message.dataset.error = String(error);
  message.setAttribute('role', error ? 'alert' : 'status');
}
function showEmailConfirmation(email, recovery = false) {
  const success = document.querySelector('[data-auth-success]');
  if (!success) return;
  document.querySelector('[data-auth-entry]').hidden = true;
  success.hidden = false;
  success.querySelector('[data-auth-success-description]').textContent = recovery
    ? `If an account exists for ${email}, we’ll send a link to reset your password.`
    : `We’ve sent a verification link to ${email}. Open it to activate your account, then sign in.`;
  success.querySelector('[data-auth-back]').textContent = recovery ? 'Try another email' : 'Use a different email';
  showMessage('');
  success.querySelector('h2').focus();
}
document.querySelector('[data-auth-back]')?.addEventListener('click', () => {
  document.querySelector('[data-auth-success]').hidden = true;
  document.querySelector('[data-auth-entry]').hidden = false;
  form.elements.email.focus();
});
async function authRequest(path, body) {
  const response = await fetch(`/api/auth/${path}`, {
    method: 'POST', credentials: 'same-origin', redirect: 'error',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(response.status === 429 ? 'Too many attempts. Please try again in a minute.' : data.message || 'Unable to complete this request. Please try again.');
  return data;
}
if (form) form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  if (button.disabled) return;
  const alternatives = [...document.querySelectorAll('[data-google-sign-in],[data-passkey-sign-in]')];
  const disabledStates = alternatives.map(button => button.disabled);
  alternatives.forEach(button => { button.disabled = true; });
  button.disabled = true; showMessage('Working…');
  const fields = new FormData(form);
  const mode = form.dataset.authForm;
  try {
    const email = String(fields.get('email') || '').trim();
    const password = String(fields.get('password') || '');
    const next = new URLSearchParams(location.search).get('next');
    const destination = next && (/^\/device\?user_code=[A-Za-z0-9-]{4,32}$/.test(next) || /^\/(?:hooks(?:\/(?:new|admin|[A-Za-z0-9-]{1,100})(?:\/edit)?)?|account\/hooks)$/.test(next)) ? next : '/account';
    const callbackURL = `${location.origin}${destination}`;
    if (mode === 'sign-up') {
      const result = await authRequest('sign-up/email', { name: String(fields.get('name') || '').trim(), email, password, callbackURL });
      if (!result.token) { showEmailConfirmation(email); return; }
    } else if (mode === 'sign-in') {
      await authRequest('sign-in/email', { email, password, callbackURL, rememberMe: true });
    } else if (mode === 'forgot-password') {
      await authRequest('request-password-reset', { email, redirectTo: `${location.origin}/reset-password` });
      showEmailConfirmation(email, true); return;
    } else if (mode === 'reset-password') {
      const token = new URLSearchParams(location.search).get('token');
      if (!token) throw new Error('This reset link is incomplete. Request a new link.');
      await authRequest('reset-password', { newPassword: password, token });
      history.replaceState(null, '', '/reset-password');
      location.assign('/sign-in'); return;
    }
    location.assign(destination);
  } catch (error) { showMessage(error instanceof Error ? error.message : 'Unable to complete this request.', true); }
  finally { button.disabled = false; alternatives.forEach((button, index) => { button.disabled = disabledStates[index]; }); }
});
const signOut = document.querySelector('[data-sign-out]');
if (signOut) signOut.addEventListener('click', async () => {
  if (signOut.disabled) return;
  signOut.disabled = true;
  try { await authRequest('sign-out', {}); location.assign('/sign-in'); }
  catch { showMessage('Unable to sign out. Please try again.', true); signOut.disabled = false; }
});
// Preserve a device approval request when moving between sign-in and sign-up.
const returnTo = new URLSearchParams(location.search).get('next');
if (returnTo && (/^\/device\?user_code=[A-Za-z0-9-]{4,32}$/.test(returnTo) || /^\/(?:hooks(?:\/(?:new|admin|[A-Za-z0-9-]{1,100})(?:\/edit)?)?|account\/hooks)$/.test(returnTo))) {
  for (const link of document.querySelectorAll('a[href="/sign-in"],a[href="/sign-up"]')) {
    link.href = `${link.getAttribute('href')}?next=${encodeURIComponent(returnTo)}`;
  }
}

for (const settingsForm of document.querySelectorAll('[data-account-form]')) {
  settingsForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = settingsForm.querySelector('button[type="submit"]');
    const status = settingsForm.querySelector('[data-form-message]');
    if (button.disabled) return;
    button.disabled = true;
    status.dataset.error = 'false';
    status.textContent = 'Saving…';
    const fields = new FormData(settingsForm);
    try {
      const mode = settingsForm.dataset.accountForm;
      if (mode === 'profile') {
        const name = String(fields.get('name') || '').trim();
        if (!name) throw new Error('Enter your name.');
        await authRequest('update-user', { name });
        status.textContent = 'Profile saved.';
      } else if (mode === 'publisher') {
        const response = await fetch('/api/hooks/publisher', {
          method: 'POST', credentials: 'same-origin', redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: String(fields.get('username') || '').trim() }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(response.status === 429 ? 'Too many attempts. Please try again in a minute.' : data.message || data.error || 'Unable to save username. Please try again.');
        settingsForm.elements.username.value = data.username;
        status.textContent = `Username saved as @${data.username}.`;
      } else if (mode === 'email') {
        await authRequest('change-email', { newEmail: String(fields.get('email') || '').trim(), callbackURL: `${location.origin}/account/settings` });
        status.textContent = 'Check your current inbox to confirm the change, then verify your new email address. Your email stays unchanged until verification is complete.';
      } else if (mode === 'password') {
        const newPassword = String(fields.get('newPassword') || '');
        if (newPassword !== fields.get('confirmPassword')) throw new Error('The new passwords do not match.');
        await authRequest('change-password', { currentPassword: String(fields.get('currentPassword') || ''), newPassword, revokeOtherSessions: true });
        settingsForm.reset();
        status.textContent = 'Password changed. Your other sessions have been signed out.';
      }
    } catch (error) {
      status.dataset.error = 'true';
      status.textContent = error instanceof Error ? error.message : 'Unable to save changes. Please try again.';
    } finally { button.disabled = false; }
  });
}
