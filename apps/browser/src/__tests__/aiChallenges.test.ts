import {
  AI_CHALLENGE_HUMAN_ACTION,
  detectAIChallenges,
  focusAIChallenge,
  listAIEmbeddedFrames,
} from '../browser/aiChallenges';
import { readAIPageProgram } from '../main/ai';

jest.mock('../main/preferences', () => ({
  getBrowserPreferences: () => jest.requireActual('../browser/preferences').defaultPreferences,
}));
jest.mock('../main/localStorage', () => ({ safeStorage: jest.requireMock('electron').safeStorage }));
jest.mock('../main/mcp', () => ({ createMCPController: jest.fn() }));

let restore: (() => void)[] = [];
beforeEach(() => {
  // jsdom has no layout: give every element a visible box.
  const rect = jest
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockReturnValue({ x: 10, y: 20, width: 300, height: 65, top: 20, left: 10, right: 310, bottom: 85 } as DOMRect);
  const rects = jest.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 300 }] as any);
  restore = [() => rect.mockRestore(), () => rects.mockRestore()];
  document.title = '';
});
afterEach(() => {
  restore.forEach((undo) => undo());
  document.body.innerHTML = '';
});

test('reports a full-page Cloudflare check for the person, with no way to solve it', () => {
  document.body.innerHTML =
    '<main>Performing security verification</main><iframe src="https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x"></iframe>';
  expect(detectAIChallenges()).toEqual({
    provider: 'Cloudflare',
    kind: 'page',
    status: 'pending',
    bounds: { x: 10, y: 20, width: 300, height: 65 },
    humanAction: AI_CHALLENGE_HUMAN_ACTION,
    count: 1,
  });
  expect(AI_CHALLENGE_HUMAN_ACTION).toMatch(/Do not click or solve it/);
});

test('finds a Turnstile box inside a form until it is answered', () => {
  document.body.innerHTML =
    '<form><input name="email"><div class="cf-turnstile" data-sitekey="x"><input type="hidden" name="cf-turnstile-response" value=""></div><button>Submit</button></form>';
  expect(detectAIChallenges()).toMatchObject({ provider: 'Cloudflare', kind: 'checkbox' });
  (document.querySelector('[name="cf-turnstile-response"]') as HTMLInputElement).value = 'token';
  expect(detectAIChallenges()).toBeUndefined();
});

test('finds reCAPTCHA and hCaptcha, putting an open image puzzle first', () => {
  document.body.innerHTML =
    '<iframe src="https://www.google.com/recaptcha/api2/anchor?k=x"></iframe><textarea name="g-recaptcha-response"></textarea>';
  expect(detectAIChallenges()).toMatchObject({ provider: 'reCAPTCHA', kind: 'checkbox', count: 1 });
  document.body.insertAdjacentHTML('beforeend', '<iframe src="https://www.google.com/recaptcha/api2/bframe?k=x"></iframe>');
  expect(detectAIChallenges()).toMatchObject({ provider: 'reCAPTCHA', kind: 'puzzle', count: 2 });
  document.body.innerHTML = '<iframe src="https://newassets.hcaptcha.com/captcha/v1/x/static/hcaptcha.html#frame=checkbox"></iframe>';
  expect(detectAIChallenges()).toMatchObject({ provider: 'hCaptcha', kind: 'checkbox' });
});

test('ignores ordinary pages and hidden widgets', () => {
  document.body.innerHTML = '<main>Normal page</main><iframe src="https://www.youtube.com/embed/x"></iframe>';
  expect(detectAIChallenges()).toBeUndefined();
  document.body.innerHTML = '<div class="cf-turnstile" style="display:none"></div>';
  expect(detectAIChallenges()).toBeUndefined();
});

test('lists visible frames from other websites by origin and position', () => {
  document.body.innerHTML =
    '<iframe src="https://pay.example.com/card"></iframe><iframe src="/same-origin"></iframe><iframe src="about:blank"></iframe>';
  expect(listAIEmbeddedFrames()).toEqual([
    { origin: 'https://pay.example.com', bounds: { x: 10, y: 20, width: 300, height: 65 } },
  ]);
});

test('focusing a check only scrolls and focuses it', () => {
  document.body.innerHTML = '<div class="cf-turnstile"><iframe src="https://challenges.cloudflare.com/x"></iframe></div>';
  const frame = document.querySelector('iframe')!;
  const scroll = jest.fn();
  (document.querySelector('.cf-turnstile') as HTMLElement).scrollIntoView = scroll;
  expect(focusAIChallenge()).toBe(true);
  expect(scroll).toHaveBeenCalled();
  expect(document.activeElement).toBe(frame);
  document.body.innerHTML = '<main>Nothing</main>';
  expect(focusAIChallenge()).toBe(false);
});

test('focus goes to an open puzzle before its checkbox', () => {
  document.body.innerHTML =
    '<iframe id="box" src="https://newassets.hcaptcha.com/captcha/v1/x/static/hcaptcha.html#frame=checkbox"></iframe>' +
    '<iframe id="puzzle" src="https://newassets.hcaptcha.com/captcha/v1/x/static/hcaptcha.html#frame=challenge"></iframe>';
  document.querySelectorAll('iframe').forEach((frame) => { frame.scrollIntoView = jest.fn(); });
  expect(focusAIChallenge()).toBe(true);
  expect(document.activeElement?.id).toBe('puzzle');
});

test('read_page includes the waiting check and other-site frames', () => {
  document.body.innerHTML =
    '<form><div class="cf-turnstile"></div></form><iframe src="https://pay.example.com/card"></iframe>';
  // eslint-disable-next-line no-eval
  const page = (0, eval)(readAIPageProgram('0'));
  expect(page.verification).toMatchObject({ provider: 'Cloudflare', kind: 'checkbox' });
  expect(page.frames).toEqual([expect.objectContaining({ origin: 'https://pay.example.com' })]);
  document.body.innerHTML = '<main>Plain</main>';
  const plain = (0, eval)(readAIPageProgram('0'));
  expect(plain.verification).toBeUndefined();
  expect(plain.frames).toBeUndefined();
});

describe('tab links for the AI', () => {
  // eslint-disable-next-line global-require
  const { tabLinkMarkdown } = require('../browser/tabReferences');
  const tab = { id: 't1', name: 'Shop', url: 'https://shop.example', icon: '', spaceId: 'default' };
  it('names the tab and keeps the link safe for Markdown', () => {
    const link = tabLinkMarkdown(tab, 'Checkout [step 2]\nPay');
    expect(link.label).toBe('Open “Checkout step 2 Pay” in Kudium');
    expect(link.url).toMatch(/^kudium:\/\/tab\/t1\?group=/);
    expect(link.markdown).toBe(`[${link.label}](${link.url})`);
    expect(link.where).toBe('Checkout step 2 Pay');
    expect(tabLinkMarkdown(tab, 'Cart', 'Shopping').where).toBe('Shopping › Cart');
    expect(tabLinkMarkdown(tab, '', 'Banking').where).toBe('Banking');
  });
  it('hides the title for locked groups', () => {
    expect(tabLinkMarkdown(tab).label).toBe('Open the tab in Kudium');
    expect(tabLinkMarkdown(tab, 'x'.repeat(200)).label.length).toBeLessThan(100);
  });
});

test('only real provider origins may end a hand-off by themselves', () => {
  // eslint-disable-next-line global-require
  const { isChallengeProviderOrigin } = require('../browser/aiChallenges');
  ['https://challenges.cloudflare.com', 'https://www.google.com', 'https://www.recaptcha.net', 'https://newassets.hcaptcha.com']
    .forEach((origin) => expect(isChallengeProviderOrigin(origin)).toBe(true));
  ['http://challenges.cloudflare.com', 'https://challenges.cloudflare.com.evil.example', 'https://evil-hcaptcha.com', 'https://shop.example', 'null']
    .forEach((origin) => expect(isChallengeProviderOrigin(origin)).toBe(false));
});
