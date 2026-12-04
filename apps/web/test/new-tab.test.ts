import {expect,test} from 'bun:test';
import {createApp} from '../src/app';
import type {Database} from '../src/db';
import {newTabSearch} from '../src/new-tab';
const app=createApp({db:{} as Database,assetOrigins:[]});
test('serves a standalone customizable start page without marketing or analytics',async()=>{
  const response=await app.request('/new-tab');const html=await response.text();
  expect(response.status).toBe(200);expect(html).toContain('Search or enter a URL');expect(html).toContain('Customize');
  expect(html).not.toContain('Download');expect(html).not.toContain('analytics.js');expect(html).not.toContain('site.css');
  expect(response.headers.get('x-frame-options')).toBeNull();
  expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'self' file: http://localhost:1212");
  for(const ext of ['css','js'])expect((await app.request(`/assets/new-tab.${ext}`)).status).toBe(200);
});
test('searches text and unsafe schemes instead of redirecting to privileged URLs',async()=>{
  expect(newTabSearch('example.com/path')).toBe('https://example.com/path');
  expect(newTabSearch('what is git')).toBe('https://www.google.com/search?q=what%20is%20git');
  for(const input of ['javascript:alert(1)','file:///etc/passwd','https://user:password@example.com','kudium://tab/secret'])expect(newTabSearch(input)).toStartWith('https://www.google.com/search?');
  const response=await app.request('/new-tab/search?q=hello');expect(response.status).toBe(302);expect(response.headers.get('location')).toBe('https://www.google.com/search?q=hello');
});
