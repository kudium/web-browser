import { ipcRenderer } from 'electron';
import type {
  BrowserLockRequest,
  BrowserLockState,
} from '../browser/browserLock';

export function bindLockScreen() {
  const form = document.querySelector('form')!;
  const input = document.querySelector('input')!;
  const unlock = document.querySelector<HTMLButtonElement>('#unlock')!;
  const touch = document.querySelector<HTMLButtonElement>('#touch')!;
  const feedback = document.getElementById('feedback')!;
  let pending = false;
  async function send(request: BrowserLockRequest) {
    if (pending) return;
    pending = true;
    unlock.disabled = touch.disabled = input.disabled = true;
    feedback.textContent = '';
    if (request.action === 'unlock') {
      unlock.setAttribute('aria-busy', 'true');
      unlock.setAttribute('aria-label', 'Unlocking…');
    }
    touch.querySelector('span')!.textContent =
      request.action === 'touch' ? 'Waiting for Touch ID…' : 'Use Touch ID';
    input.value = '';
    try {
      const state: BrowserLockState = await ipcRenderer.invoke(
        'browser-lock',
        request,
      );
      touch.hidden = !state.touchID || !state.touchAvailable;
      if (state.error) feedback.textContent = state.error;
      if (state.allowAI)
        document.getElementById('hint')!.textContent =
          'Background AI access is on';
    } catch {
      feedback.textContent = 'Cannot unlock right now. Please try again.';
    } finally {
      pending = false;
      unlock.disabled = touch.disabled = input.disabled = false;
      unlock.removeAttribute('aria-busy');
      unlock.setAttribute('aria-label', 'Unlock');
      touch.querySelector('span')!.textContent = 'Use Touch ID';
      input.focus();
    }
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    void send({ action: 'unlock', passcode: input.value });
  };
  touch.onclick = () => {
    void send({ action: 'touch' });
  };
  input.oninput = () => {
    feedback.textContent = '';
  };
  ipcRenderer.on('browser-lock-reveal', () => {
    input.value = '';
    form.inert = true;
    document.body.classList.add('revealing');
  });
  ipcRenderer.on('browser-lock-reset', () => {
    input.value = '';
    feedback.textContent = '';
  });
  // A click on the glass is an explicit request. Focus, wake, window
  // movement, and interaction with the passcode controls are not.
  document.addEventListener('click', (event) => {
    if (
      !event.isTrusted ||
      event.button !== 0 ||
      touch.hidden ||
      touch.disabled ||
      form.inert ||
      !(event.target instanceof Element) ||
      event.target.closest('.entry, button')
    )
      return;
    void send({ action: 'touch' });
  });
  void send({ action: 'status' });
}
