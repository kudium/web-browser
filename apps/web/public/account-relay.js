(() => {
  const root = document.querySelector('[data-account-relay]');
  if (!root) return;
  const get = selector => root.querySelector(selector);
  const list = get('[data-relay-list]'), form = get('[data-relay-create]');
  const feedback = get('[data-relay-feedback]'), refresh = get('[data-relay-refresh]');
  const secret = get('[data-relay-secret]'), token = get('[data-relay-token]');
  const copy = get('[data-relay-copy]'), done = get('[data-relay-done]');
  let busy = false, loaded = false, alive = true;
  function clearSecret() { token.type = 'password'; token.value = ''; secret.hidden = true; copy.textContent = 'Copy'; }
  function node(tag, className, text) {
    const value = document.createElement(tag); value.className = className; value.textContent = text; return value;
  }
  async function request(path = '', options = {}) {
    const response = await fetch(`/relay/devices${path}`, {
      ...options, credentials: 'same-origin', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      if (response.status === 401) throw new Error('Your session expired. Sign in again to manage connections.');
      if (response.status === 429) throw new Error('Device limit reached. Remove an unused connection and retry.');
      throw new Error('Could not update browser connections. Retry.');
    }
    return response.json();
  }
  function render(devices) {
    list.replaceChildren();
    if (!devices.length) list.append(node('p', 'account-session-status', 'No browser connections yet.'));
    for (const device of devices) {
      if (!/^[a-z0-9]{16}$/.test(device.deviceId)) continue;
      const row = node('div', 'account-session', '');
      const info = node('div', 'account-session-info', '');
      info.append(node('div', 'account-session-title', String(device.name)), node('p', `account-session-meta${device.online ? ' account-online' : ''}`, device.online ? 'Connected' : 'Offline'));
      const actions = node('div', 'account-session-actions', '');
      const remove = node('button', 'account-button', 'Remove'); remove.type = 'button';
      const cancel = node('button', 'account-button', 'Cancel'); cancel.type = 'button';
      let confirming = false;
      cancel.addEventListener('click', () => { confirming = false; cancel.remove(); remove.textContent = 'Remove'; feedback.textContent = ''; });
      remove.addEventListener('click', async () => {
        if (busy) return;
        if (!confirming) { confirming = true; actions.prepend(cancel); remove.textContent = 'Confirm removal'; feedback.textContent = 'This disconnects the browser and its AI connectors.'; return; }
        await act(async () => { await request(`/${device.deviceId}`, { method: 'DELETE' }); await load(); });
      });
      actions.append(remove); row.append(info, actions); list.append(row);
    }
  }
  async function load() {
    const result = await request();
    if (!Array.isArray(result.devices)) throw new Error('Could not load browser connections. Retry.');
    if (alive) { render(result.devices); loaded = true; }
  }
  async function act(operation) {
    if (busy) return;
    busy = true; feedback.textContent = ''; refresh.disabled = true;
    for (const control of form.elements) control.disabled = true;
    try { await operation(); }
    catch (error) { if (alive) feedback.textContent = error.message; }
    finally { busy = false; if (alive) { refresh.disabled = false; for (const control of form.elements) control.disabled = false; } }
  }
  refresh.addEventListener('click', () => act(load));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    void act(async () => {
      clearSecret();
      const result = await request('', { method: 'POST', body: JSON.stringify({ name: form.elements.name.value.trim() }) });
      if (!/^kd_[A-Za-z0-9_-]{20,}$/.test(result.deviceToken)) throw new Error('The relay returned an invalid token. Refresh connections and retry.');
      if (!alive) return;
      token.value = result.deviceToken; secret.hidden = false; token.focus();
      // A failed list refresh must not discard the only copy of the new token.
      await load();
    });
  });
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(token.value); if (alive) copy.textContent = 'Copied'; }
    catch { if (alive) { token.type = 'text'; token.focus(); token.select(); feedback.textContent = 'Copy the selected token, then choose Done.'; } }
  });
  done.addEventListener('click', () => { clearSecret(); token.type = 'password'; });
  window.addEventListener('kudium-workspace-view', event => { if (event.detail === 'devices' && !loaded) void act(load); });
  window.addEventListener('pagehide', () => { alive = false; clearSecret(); list.replaceChildren(); });
})();
