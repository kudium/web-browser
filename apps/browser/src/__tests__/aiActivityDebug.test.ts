import { createHash } from 'node:crypto';
import { aiActivityDebugCapture, aiActivityToolMetadata, redactActivityArguments, redactActivityScript } from '../main/aiActivityDebug';
import { AIActivityLogStore } from '../browser/aiActivityLog';

it('removes free text, nested secrets, file bytes and credentials before capture', () => {
  const value = redactActivityArguments({tabId:'tab-one', frameId:'frame-2', args:{n:41, password:'private', text:'private', nested:{authorization:'private', arbitrary:'private'}}, paths:['/private'], base64:'private'});
  expect(value).not.toContain('private');
  expect(JSON.parse(value)).toMatchObject({tabId:'tab-one',frameId:'frame-2',args:{n:41,password:'[redacted]'}});
});
it('bounds nesting and does not invoke getters or serialize circular values', () => {
  let read=false;
  const value:any={large:Array.from({length:10000},()=> 'private')};value.self=value;
  Object.defineProperty(value,'getter',{enumerable:true,get(){read=true;throw new Error('private');}});
  const captured=redactActivityArguments(value);
  expect(read).toBe(false);expect(captured.length).toBeLessThanOrEqual(8192);
  expect(captured).not.toContain('private');expect(captured).toContain('[circular]');
});
it('keeps script structure while redacting escaped strings, templates, comments, regexes and numeric literals', () => {
  const source='// private\nconst token = "pri\\u0076ate"; const x = `private ${args.n}`; const r = /private/; return document.querySelector("#private").textContent + 123456789;';
  const capture=redactActivityScript(source);
  expect(capture).not.toMatch(/private|pri\\u0076ate|123456789/);
  expect(capture).toContain('document.querySelector');expect(capture).toContain('args.n');
});
it('withholds invalid or oversized script source instead of falling back to raw data', () => {
  expect(redactActivityScript('return "private')).toContain('omitted');
  expect(redactActivityScript('private'.repeat(10000))).toContain('omitted');
});
it('hashes original evaluate source independently of debug mode', () => {
  const args={source:'return args.n + 1',intent:'Verify DOM',frameId:'editor'};
  expect(aiActivityToolMetadata('evaluate',args)).toMatchObject({sourceSha256:createHash('sha256').update(args.source).digest('hex'),intent:'Verify DOM',frameId:'editor'});
  expect(aiActivityToolMetadata('click',args)).toEqual({});
  expect(aiActivityDebugCapture('evaluate',args).script).toContain('args.n');
});
it('defaults off, excludes debug from agent reads, and purges it on disable even for unfinished rows', () => {
  const store=new AIActivityLogStore();
  const row={source:'internal' as const,agent:'AI',kind:'tool' as const,status:'running' as const,summary:'evaluate',debug:{arguments:'{"n":41}',script:'return args.n'}};
  store.append(row);expect(store.read()[0].debug).toBeUndefined();
  store.setDebugCapture(true);const entry=store.append(row);
  expect(store.read()[1].debug).toBeDefined();expect(store.readMetadata()[1]).not.toHaveProperty('debug');
  store.setDebugCapture(false);expect(store.read()[1].debug).toBeUndefined();
  store.update(entry.id,{status:'completed',debug:row.debug});expect(store.read()[1].debug).toBeUndefined();
  expect(store.read()[1].revision).toBeGreaterThan(0);
  store.clear();expect(store.read()).toEqual([]);
});
