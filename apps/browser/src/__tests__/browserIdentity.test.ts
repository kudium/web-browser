/** @jest-environment node */
import { browserUserAgent, websiteUserAgent } from '../main/browserIdentity';

const engine = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.8078.109';
const chromium = `${engine} Safari/537.36`;
const google = `${engine} Electron/45.5.0 Safari/537.36`;

it.each(['KudiumBrowser', 'Kudium Browser', 'touch-box'])(
  'keeps the installed Chromium version while removing %s and Electron',
  app => {
    const original = `${engine} ${app}/1.0.77 Electron/45.5.0 Safari/537.36`;
    expect(browserUserAgent(original)).toBe(chromium);
    expect(browserUserAgent(chromium)).toBe(chromium);
  }
);

it.each([
  'https://accounts.google.com',
  'https://accounts.google.com/ServiceLogin?service=mail',
  'https://ACCOUNTS.GOOGLE.COM:443/o/oauth2/v2/auth',
])('restores the installed Electron version for %s', destination => {
  expect(websiteUserAgent(chromium, destination, '45.5.0')).toBe(google);
  expect(websiteUserAgent(chromium, destination, '')).toBe(chromium);
});

it.each([
  '',
  'http://accounts.google.com/',
  'https://accounts.google.com:444/',
  'https://accounts.google.com.example.org/',
  'https://accounts.google.com@example.org/',
  'https://mail.google.com/',
  'https://calendar.google.com/',
  'https://linear.app/login?from=https://accounts.google.com/',
])('keeps Chromium for destinations outside the Google Accounts origin (%s)', destination => {
  expect(websiteUserAgent(chromium, destination, '45.5.0')).toBe(chromium);
});
