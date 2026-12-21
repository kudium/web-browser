/** @jest-environment node */
import type { Session } from 'electron';
import { checkAISite, recordAISiteResponse } from '../main/aiSiteLimits';

const now = Date.UTC(2026, 0, 1);
const url = 'https://shop.example.test/order?private=hidden';
const base = { url, method: 'GET', resourceType: 'mainFrame', statusCode: 429 };

it.each(['90', new Date(now + 90000).toUTCString()])(
  'honors Retry-After %s across tabs in the same session and origin',
  (retry) => {
    const session = {} as Session;
    recordAISiteResponse(
      session,
      { ...base, responseHeaders: { 'Retry-After': [retry] } },
      now,
    );
    recordAISiteResponse(session, base, now + 1);
    const check = () => checkAISite(session, url, now + 89999);
    expect(check).toThrow(/HTTP 429.*00:01:30/);
    expect(check).not.toThrow(/private|hidden/);
    expect(() => checkAISite(session, new URL(url).origin, now)).toThrow(
      /HTTP 429/,
    );
    checkAISite(session, url, now + 90000);
    checkAISite({} as Session, url, now);
    checkAISite(session, 'https://other.test/', now);
  },
);

it('ignores static resources, falls back for malformed headers and reports access denials', () => {
  const session = {} as Session;
  recordAISiteResponse(session, { ...base, resourceType: 'image' }, now);
  checkAISite(session, url, now);
  recordAISiteResponse(
    session,
    { ...base, responseHeaders: { 'retry-after': ['invalid'] } },
    now,
  );
  expect(() => checkAISite(session, url, now + 59999)).toThrow(/HTTP 429/);
  checkAISite(session, url, now + 60000);
  recordAISiteResponse(session, { ...base, statusCode: 403 }, now + 61000);
  expect(() => checkAISite(session, url, now + 61001)).toThrow(/HTTP 403/);
});

it('stops repeated rejected writes, with success and expiry resetting failure counts', () => {
  const session = {} as Session;
  const post = {
    ...base,
    resourceType: 'xhr',
    method: 'POST',
    statusCode: 422,
  };
  recordAISiteResponse(session, post, now);
  recordAISiteResponse(session, { ...post, statusCode: 200 }, now + 1);
  recordAISiteResponse(session, post, now + 2);
  checkAISite(session, url, now + 3);
  recordAISiteResponse(session, post, now + 61000);
  checkAISite(session, url, now + 61001);
  recordAISiteResponse(session, post, now + 61002);
  expect(() => checkAISite(session, url, now + 62000)).toThrow(
    /failed submissions/,
  );
  checkAISite(session, url, now + 121002);
});

it('honors a service cooldown and keeps a longer deadline after another failure', () => {
  const session = {} as Session;
  recordAISiteResponse(
    session,
    {
      ...base,
      statusCode: 503,
      responseHeaders: { 'retry-after': ['120'] },
    },
    now,
  );
  recordAISiteResponse(session, base, now + 1000);
  expect(() => checkAISite(session, url, now + 119999)).toThrow(/HTTP 503/);
  checkAISite(session, url, now + 120000);
});
