/** @jest-environment node */
import fs from 'fs';
import path from 'path';
import { newTabPage } from '../../../web/src/new-tab';

const { JSDOM } = require('jsdom');
const script = fs.readFileSync(path.resolve(__dirname, '../../../web/public/new-tab.js'), 'utf8');
let dom: any;
let parent: { postMessage: jest.Mock };
beforeEach(() => {
  dom = new JSDOM(newTabPage(), { url: 'https://browser.kudium.com/new-tab', runScripts: 'outside-only' });
  parent = { postMessage: jest.fn() };
  Object.defineProperty(dom.window, 'parent', { value: parent });
  dom.window.eval(script);
});
afterEach(() => dom.window.close());
function send(sites: unknown, source: unknown = parent) {
  dom.window.dispatchEvent(new dom.window.MessageEvent('message', { source, data: { type: 'kudium-new-tab-sites', sites } }));
}
const site = { id: 'a', url: 'https://example.com/project', title: 'Project' };

it('replaces default shortcuts with group tabs and focuses them without navigation', () => {
  expect(dom.window.document.querySelector('header')).toBeNull();
  expect(parent.postMessage).toHaveBeenCalledWith({ type: 'kudium-new-tab-ready' }, '*');
  send([site]);
  const list = dom.window.document.querySelector('#shortcuts');
  expect(list.getAttribute('aria-label')).toBe('Group sites');
  expect(list.children.length).toBe(1);
  expect(list.textContent).toContain('Project');
  list.querySelector('a').click();
  expect(parent.postMessage).toHaveBeenLastCalledWith({ type: 'kudium-new-tab-select', id: 'a' }, '*');
  send([]);
  expect(list.children.length).toBe(0);
  send(null);
  expect(list.children.length).toBe(3);
  list.querySelector('a').click();
  expect(parent.postMessage).toHaveBeenLastCalledWith({ type: 'kudium-new-tab-open', url: 'https://www.wikipedia.org/' }, '*');
});

it('rejects other senders and unsafe URLs and renders group titles as text', () => {
  send([site], dom.window);
  expect(dom.window.document.querySelector('#shortcuts').children.length).toBe(3);
  send([
    { ...site, title: '<img src=x onerror=alert(1)>', icon: 'file:///private/icon.png' },
    { ...site, url: 'javascript:alert(1)' },
    { ...site, url: 'https://user:password@example.com/' },
    { ...site, url: 'about:blank' },
  ]);
  const list = dom.window.document.querySelector('#shortcuts');
  expect(list.children.length).toBe(1);
  expect(list.textContent).toContain('<img src=x onerror=alert(1)>');
  expect(list.querySelector('img')).toBeNull();
});

it('accepts only a safe parent accent without replacing the chosen background or saved settings', () => {
  const appearance = (accent: unknown, source: unknown = parent) => dom.window.dispatchEvent(new dom.window.MessageEvent('message', { source, data: { type: 'kudium-new-tab-appearance', accent } }));
  const body = dom.window.document.body;
  appearance('#568fe0', dom.window);
  expect(body.style.getPropertyValue('--space-accent')).toBe('');
  appearance('#568fe0');
  expect(body.style.getPropertyValue('--space-accent')).toBe('#568fe0');
  expect(body.dataset.spaceAccent).toBe('true');
  expect(body.dataset.theme).toBe('mist');
  appearance('url(https://evil.example/image)');
  expect(body.style.getPropertyValue('--space-accent')).toBe('#568fe0');
  appearance('#df6363');
  expect(body.style.getPropertyValue('--space-accent')).toBe('#df6363');
  expect(dom.window.localStorage.getItem('kudium-new-tab-v1')).toBeNull();
  appearance(null);
  expect(body.style.getPropertyValue('--space-accent')).toBe('');
  expect(body.dataset.spaceAccent).toBeUndefined();
});

it('keeps large groups compact and exposes all tabs on request', () => {
  send(Array.from({ length: 12 }, (_, index) => ({ ...site, id: `tab-${index}`, title: `Project page ${index}` })));
  const list = dom.window.document.querySelector('#shortcuts');
  const more = dom.window.document.querySelector('#toggle-sites');
  const visibleCount = () => Array.from(list.children).filter((child: any) => !child.hidden).length;
  expect(visibleCount()).toBe(6);
  expect(more.hidden).toBe(false);
  expect(more.textContent).toBe('Show all (12)');
  more.click();
  expect(visibleCount()).toBe(12);
  expect(more.getAttribute('aria-expanded')).toBe('true');
  expect(more.textContent).toBe('Show fewer');
  more.click();
  expect(visibleCount()).toBe(6);
  dom.window.document.querySelector('#show-shortcuts').click();
  expect(more.hidden).toBe(true);
  expect(list.hidden).toBe(true);
  expect(dom.window.document.querySelector('.landscape circle')).toBeNull();
});

it('delegates raw search input to the browser instead of choosing a search engine', () => {
  const input = dom.window.document.querySelector('[name=q]');
  const form = dom.window.document.querySelector('form');
  input.value = '  browser tips & tricks  ';
  const event = new dom.window.Event('submit', { bubbles: true, cancelable: true });
  form.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(parent.postMessage).toHaveBeenLastCalledWith({ type: 'kudium-new-tab-search', query: 'browser tips & tricks' }, '*');
});
