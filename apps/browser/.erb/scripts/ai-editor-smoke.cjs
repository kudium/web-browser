// Run via background-electron.cjs ai-automation-contract-smoke.cjs.
// Optional KUDIUM_EDITOR_FIXTURES points to a disposable npm prefix with
// react@18 react-dom@18 draft-js@0.11.7 lexical@0.54 @lexical/rich-text@0.54
// prosemirror-state prosemirror-view prosemirror-schema-basic.
const assert = require('node:assert/strict');
const { buildSync } = require('esbuild');

module.exports = async function checkEditors(view, client) {
  const evaluate = (code) => view.webContents.executeJavaScript(code);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const invoke = (name, args) =>
    client.callTool({ name, arguments: { tabId: 'page', ...args } });
  async function call(name, args) {
    const result = await invoke(name, args);
    assert(!result.isError, result.content[0].text);
    return JSON.parse(result.content[0].text);
  }
  const read = (format = 'compact') =>
    call('read_page', { format, maxText: 0 });
  await evaluate(`document.body.innerHTML = '<input aria-label="Search"><div><span>Post your reply</span><button disabled>Reply</button></div><div hidden id="hidden"></div><div id="plain" contenteditable aria-placeholder="Plain"></div><div contenteditable="plaintext-only" data-placeholder="Notes"></div><div id="draft"></div><div id="lexical"></div><div id="pm"></div>';
    window.enters = 0;
    document.querySelector('input').onkeydown = event => {if(event.isTrusted && event.key==='Enter') enters++};
    document.querySelector('span').onpointerdown = event => {
      if(!event.isTrusted) return;
      const area = document.createElement('textarea');
      area.placeholder = 'Post your reply';
      area.oninput = () => area.nextElementSibling.disabled = !area.value;
      event.target.replaceWith(area);
    };
    window.editorValues = {};
    window.beforeCount = window.inputCount = 0;
    document.addEventListener('beforeinput', e => { if(e.isTrusted) beforeCount++; },true);
    document.addEventListener('input', e => { if(e.isTrusted) inputCount++; },true);
    document.querySelector('#plain').oninput = e => { editorValues.Plain = e.target.innerText; };
    true`);
  const missing = await invoke('find_element', { selector: 'css=#missing' });
  assert(
    missing.isError && /not found/i.test(missing.content[0].text),
    missing.content[0].text,
  );
  assert.match(missing.content[0].text, /find_element/);
  const hidden = await invoke('find_element', { selector: 'css=#hidden' });
  assert(hidden.isError && /not visible/i.test(hidden.content[0].text));
  const invalid = await invoke('type', {
    selector: 'css=#draft',
    text: 'should fail',
  });
  assert(
    invalid.isError && /not editable/i.test(invalid.content[0].text),
    invalid.content[0].text,
  );
  await call('type', { selector: 'css=input', text: 'Search text' });
  await call('press_key', { key: 'Enter' });
  assert.equal(await evaluate('enters'), 1);
  const initial = await read();
  const prompt = initial.elements.find((e) => e.opensEditor);
  assert(prompt);
  await call('click', { snapshotId: initial.snapshotId, elementId: prompt.id });
  assert.equal(await evaluate('document.activeElement.tagName'), 'TEXTAREA');
  await call('press_key', { key: 'k' });
  const mounted = await read('detailed');
  const area = mounted.elements.find(
    (e) => e.role === 'textbox' && e.label === 'Post your reply',
  );
  assert.equal(area.value, 'k');
  await call('type', {
    snapshotId: mounted.snapshotId,
    elementId: area.id,
    text: 'draft',
    mode: 'insert',
  });
  const check = await read();
  assert(check.elements.some((e) => e.label === 'Reply' && !e.disabled));
  assert(check.elements.some((e) => e.value === 'kdraft'));
  await call('type', {
    selector: 'role=textbox[name="Post your reply"]',
    text: '',
    mode: 'replace',
  });
  assert(
    (await read()).elements.some((e) => e.label === 'Reply' && e.disabled),
  );
  assert(
    (await read()).elements.some(
      (e) => e.contentEditable && e.label === 'Notes' && e.value === '',
    ),
  );
  await evaluate(
    `document.querySelector('#plain').setAttribute('aria-readonly','true')`,
  );
  const locked = await invoke('type', {
    selector: 'css=#plain',
    text: 'blocked',
  });
  assert(locked.isError && /read-only/i.test(locked.content[0].text));
  await evaluate(`document.querySelector('#plain').removeAttribute('aria-readonly');
    document.querySelector('#plain').onfocus = () => document.querySelector('input').focus();true`);
  const redirected = await invoke('type', {
    selector: 'css=#plain',
    text: 'blocked',
  });
  assert(
    redirected.isError && /keyboard focus/i.test(redirected.content[0].text),
    redirected.content[0].text,
  );
  assert.equal(
    await evaluate("document.querySelector('input').value"),
    'Search text',
  );
  await evaluate("document.querySelector('#plain').onfocus=null");
  const labels = ['Plain'];
  if (process.env.KUDIUM_EDITOR_FIXTURES) {
    const script = buildSync({
      bundle: true,
      write: false,
      platform: 'browser',
      define: { global: 'globalThis', 'process.env.NODE_ENV': '"production"' },
      stdin: {
        resolveDir: process.env.KUDIUM_EDITOR_FIXTURES,
        contents: `
        import React from 'react';
        import {createRoot} from 'react-dom/client';
        import {Editor,EditorState as DraftState} from 'draft-js';
        import {createEditor,$getRoot,$createParagraphNode} from 'lexical';
        import {registerRichText} from '@lexical/rich-text';
        import {EditorView} from 'prosemirror-view';
        import {EditorState} from 'prosemirror-state';
        import {schema} from 'prosemirror-schema-basic';
        function Draft(){
          const [state,set] = React.useState(()=>DraftState.createEmpty());
          return React.createElement(Editor,{editorState:state,ariaLabel:'Draft',placeholder:'Write here',
            onChange:value=>{set(value);editorValues.Draft=value.getCurrentContent().getPlainText()}});
        }
        createRoot(document.getElementById('draft')).render(React.createElement(Draft));
        const editor=createEditor({namespace:'demo',onError:e=>{throw e}});
        registerRichText(editor);
        const root=document.getElementById('lexical');
        root.contentEditable='true';root.setAttribute('aria-label','Lexical');
        editor.setRootElement(root);
        editor.registerUpdateListener(({editorState})=>editorState.read(()=>{editorValues.Lexical=$getRoot().getTextContent()}));
        editor.update(()=>$getRoot().append($createParagraphNode()));
        new EditorView(document.getElementById('pm'),{state:EditorState.create({schema}),attributes:{'aria-label':'ProseMirror'},
          dispatchTransaction(tr){this.updateState(this.state.apply(tr));editorValues.ProseMirror=this.state.doc.textContent}});
      `,
      },
    });
    await evaluate(script.outputFiles[0].text);
    await wait(150);
    labels.push('Draft', 'Lexical', 'ProseMirror');
  }
  for (const label of labels) {
    const page = await read();
    const editor = page.elements.find((e) => e.label === label);
    assert(
      editor?.contentEditable && editor.role === 'textbox',
      JSON.stringify(page.elements),
    );
    const target = { elementId: editor.id, snapshotId: page.snapshotId };
    await call('type', { ...target, text: 'hello', mode: 'insert' });
    await wait(100);
    assert.equal(
      await evaluate(`editorValues[${JSON.stringify(label)}]`),
      'hello',
      label + ' state',
    );
    await call('type', { ...target, text: ' world', mode: 'insert' });
    await wait(100);
    const current = (await read('detailed')).elements.find(
      (e) => e.label === label,
    );
    assert.equal(current.id, editor.id);
    assert.equal(current.value, 'hello world', label);
    const selector = 'role=textbox[name="' + label + '"]';
    await call('type', { selector, text: 'changed', mode: 'replace' });
    await wait(100);
    assert.equal(
      await evaluate(`editorValues[${JSON.stringify(label)}]`),
      'changed',
      label + ' replacement',
    );
    await call('type', { selector, text: '', mode: 'replace' });
    await wait(100);
    assert.equal(
      await evaluate(`editorValues[${JSON.stringify(label)}]`),
      '',
      label + ' clearing',
    );
    console.log('PASS editor', label);
  }
  assert(await evaluate('beforeCount > 0 && inputCount > 0'));
  await evaluate(`document.body.innerHTML='<button>Other</button>'.repeat(300)+'<div contenteditable="true" aria-label="Late">test</div>';
    document.querySelector('[contenteditable]').focus();true`);
  const busy = await read();
  assert.equal(busy.elements.length, 250);
  assert(
    busy.elements.some(
      (e) => e.label === 'Late' && e.value === 'test' && e.contentEditable,
    ),
  );
  await evaluate(`document.body.innerHTML = '<button>Other</button>'.repeat(300) +
    '<div hidden role="dialog"><textarea placeholder="Hidden"></textarea></div>' +
    '<div role="dialog" style="position:fixed;top:10px;left:10px"><textarea placeholder="Post your reply"></textarea><button disabled>Reply</button></div>';
    const box = document.querySelector('[placeholder="Post your reply"]');
    box.oninput = () => box.nextElementSibling.disabled = !box.value;
    true`);
  for (const format of ['compact', 'detailed']) {
    const page = await read(format);
    assert.match(page.elementGuidance, /250.*find_element/);
    assert.equal(page.elements.length, 250);
    assert(!page.elements.some(e => e.label === 'Hidden'));
    const field = page.elements.find(e => e.label === 'Post your reply');
    assert.equal(field.role, 'textbox');
    assert(page.elements.some(e => e.label === 'Reply' && e.disabled));
    await call('type', {elementId: field.id, snapshotId: page.snapshotId, text: 'sample', mode: 'insert'});
    const after = await read(format);
    assert.equal(after.elements.find(e => e.id === field.id).value, 'sample');
    assert(after.elements.some(e => e.label === 'Reply' && !e.disabled));
    await call('type', {elementId: field.id, snapshotId: after.snapshotId, text: '', mode: 'replace'});
  }
  await evaluate(`box.value = 'sample'; box.onbeforeinput = e => e.preventDefault(); true`);
  const rejected = await invoke('type', {selector:'css=[placeholder="Post your reply"]', text:'sample', mode:'insert'});
  assert(rejected.isError && /avoid duplicate input/.test(rejected.content[0].text), rejected.content[0].text);
  await evaluate(`box.oninput = () => setTimeout(() => box.value = '', 20); true`);
  const reverted = await invoke('type', {selector:'css=[placeholder="Post your reply"]', text:'temporary', mode:'replace'});
  assert(reverted.isError && /Could not verify/.test(reverted.content[0].text), reverted.content[0].text);
  assert(!reverted.content[0].text.includes('temporary'));
  console.log('PASS unfocused dialog, recovery guidance, cancelled insertion and reverted edit');
  console.log(
    'PASS pointer-mounted editor, focused keys, bounded reads, clear diagnostics, read-only and focus redirection',
  );
  await view.webContents.loadURL('https://permission.fixture.test/');
};
