/* CodeMirror snippets use literal ${...} placeholders; ancestor scans skip non-object nodes. */
/* eslint-disable no-template-curly-in-string, no-continue */
import {
  Completion,
  CompletionContext,
  CompletionResult,
  snippetCompletion,
} from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';

const activity =
  'create({\n  title: "${Something changed}",\n  message: "${What changed}",\n  url: context.url\n})';
const note =
  'create({\n  title: "${Page note}",\n  body: "${Markdown content}"\n})';
const members: Record<string, Completion[]> = {
  ambient: [
    {label:'current',type:'property',info:'Current left, center, right hex colors, source and brightness (0 to 1), or null.'},
    snippetCompletion('onChange(sample => {\n  ${}\n})', {label:'onChange', type:'function',info:'Subscribe to changes. Returns an unsubscribe function.'}),
  ],
  context: [
    {label:'ambient',type:'namespace',info:'Focused media colors when 3D ambient is enabled in this space.'},
    {label:'appearance',type:'namespace',info:'Validated browser backgrounds; no arbitrary app CSS.'},
    {label:'decorations',type:'namespace',info:'Mouse-transparent images and isolated canvas / Three.js scenes.'},
    {label:'theme',type:'namespace',info:'Read-only resolved browser colors: primary, frame and contrast.'},
    {label:'panel',type:'namespace',info:'Render structured output or sandboxed HTML in the shared sidebar Panels page.'},
    {
      label: 'signal',
      type: 'property',
      detail: 'AbortSignal',
      info: 'Aborted when this hook stops.',
    },
    {
      label: 'runId',
      type: 'property',
      detail: 'string',
      info: 'Identity of this hook stage execution.',
    },
    snippetCompletion('onCleanup(() => {\n  ${cleanup}\n})', {
      label: 'onCleanup',
      type: 'function',
      info: 'Clean up DOM changes and disconnect observers when the hook stops.',
    }),
    snippetCompletion('setInterval(() => {\n  ${callback}\n}, ${1000})', {
      label: 'setInterval',
      type: 'function',
      info: 'A repeating timer owned by this hook.',
    }),
    snippetCompletion('setTimeout(() => {\n  ${callback}\n}, ${1000})', {
      label: 'setTimeout',
      type: 'function',
      info: 'A timer owned by this hook.',
    }),
    snippetCompletion(
      'listen(document, "${click}", (event) => {\n  ${callback}\n})',
      {
        label: 'listen',
        type: 'function',
        info: 'Register a listener removed automatically when the hook stops.',
      }
    ),
    {label:'os',type:'namespace',info:'Operating system APIs, including os.battery.'},
    {label:'toast',type:'namespace',info:'Browser-owned dismissible notifications and action callbacks.'},
    {
      label: 'activity',
      type: 'namespace',
      info: 'Create an in-app Activity alert with context.activity.create({ title, message, url }).',
    },
    {
      label: 'notes',
      type: 'namespace',
      info: 'Save a Markdown note and create a linked Activity alert.',
    },
    {
      label: 'url',
      type: 'property',
      detail: 'string',
      info: 'The current page URL.',
    },
    {
      label: 'document',
      type: 'variable',
      detail: 'Document',
      info: 'The current page DOM.',
    },
    {
      label: 'content',
      type: 'property',
      detail: 'string',
      info: 'The current page HTML.',
    },
    {
      label: 'page',
      type: 'namespace',
      info: 'Reload, stop, or navigate the page history.',
    },
    snippetCompletion('log(${message})', {
      label: 'log',
      type: 'function',
      detail: '(message)',
      info: 'Write to the hook log.',
    }),
    snippetCompletion('notify("${approvedKey}", "${message}")', {
      label: 'notify',
      type: 'function',
      detail: '(key, text)',
      info: 'Send to an approved notification binding. Configure the binding before using its key.',
    }),
  ],
  activity: [
    snippetCompletion(activity, {
      label: 'create',
      type: 'function',
      detail: '({ title, message?, url? }) → Promise',
      info: 'Creates an unread Activity alert. Use await to wait for saving. URL must be HTTP or HTTPS.',
    }),
  ],
  os: ['battery','power','appearance','network','locale'].map(label=>({label,type:'namespace' as const,info:'Operating system status.'})),
  'os.power': [snippetCompletion('get()',{label:'get',type:'function',info:'Power source and cached Low Power Mode.'}),snippetCompletion('onChange(${handler})',{label:'onChange',type:'function',info:'Power-source/wake events; cleanup is automatic.'})],
  'os.appearance': [snippetCompletion('get()',{label:'get',type:'function',info:'Dark mode, reduced motion/transparency and contrast.'}),snippetCompletion('onChange(${handler})',{label:'onChange',type:'function',info:'System appearance events; cleanup is automatic.'})],
  'os.network': [snippetCompletion('get()',{label:'get',type:'function',info:'Local online/offline status, not website reachability.'}),snippetCompletion('onChange(${handler})',{label:'onChange',type:'function',info:'Online/offline events; cleanup is automatic.'})],
  'os.locale': [snippetCompletion('get()',{label:'get',type:'function',info:'Language, preferred languages and time zone.'})],
  'os.battery': [snippetCompletion('get()', {label:'get',type:'function',info:'Read cached battery status: available, percent, charging, onBattery and sampledAt.'})],
  toast: [
    snippetCompletion('show({id:"${notice}",title:"${Notice}",message:"${Message}"})',{label:'show',type:'function',info:'Show a browser-owned toast. Five seconds, ten with action.'}),
    snippetCompletion('onAction("${action}",async()=>{\n  ${handler}\n})',{label:'onAction',type:'function',info:'Register a toast action; removed automatically when this hook stops.'}),
  ],
  appearance: [
    snippetCompletion('set({target:"frame",background:{color:"#243b38"}})',{label:'set',type:'function',info:'Patch this hook’s validated appearance override.'}),
    snippetCompletion('reset()',{label:'reset',type:'function',info:'Remove this hook’s appearance overrides.'}),
  ],
  decorations: [
    snippetCompletion('add({id:"${widgets}",target:"space",layer:"foreground",renderer:"html",surface:{type:"space",interactive:true,restoreOnHover:false},content:{type:"html",html:"${markup}",css:"${styles}",script:"${widget code}"}})',{label:'add HTML widgets',type:'function',info:'Isolated interactive HTML/CSS, with local scene.root and scene.restore(). Browser-owned controls restore tabs. See the calendar/timezone example.'}),
    snippetCompletion('add({id:"${space}",target:"space",layer:"foreground",renderer:"canvas",surface:{type:"space",restoreOnHover:true,idleMs:4000},size:{width:320,height:768},script:"${scene code}"})',{label:'add sidebar space',type:'function',info:'Paint favorites, search and tabs while preserving their state. Use space-content for list-only coverage. Hover restores access; scene.restore() hides only its own surface. See the quiet garden example.'}),
    snippetCompletion('add({id:"${snacker}",target:"space",renderer:"webgl",script:"${scene code}",overlay:{idleMs:4000,stepMs:2800},events:["overlay-changed"]})',{label:'add cookie cat',type:'function',info:'A reusable idle cover; isolated scenes receive safe attention/progress events. See the mischievous cookie cat example.'}),
    snippetCompletion('add({id:"${cat}",target:"space",asset:"${data:image/png;base64,...}",animation:{preset:"hop"}})',{label:'add',type:'function',info:'Add or replace a bounded decoration by id.'}),
    snippetCompletion('remove("${cat}")',{label:'remove',type:'function',info:'Remove this hook’s decoration by id.'}),
    snippetCompletion('reset()',{label:'reset',type:'function',info:'Remove all this hook’s decorations.'}),
  ],
  theme: [
    {label:'primary',type:'property',info:'The current browser primary color (hex).'},
    {label:'frame',type:'property',info:'The current browser frame color (hex).'},
    {label:'contrast',type:'property',info:'Readable text color for the primary background (hex).'},
  ],
  panel: [
    snippetCompletion('loadState("${navigator}")',{label:'loadState',type:'function',info:'Restore encrypted JSON state for this hook, website and group; null when absent.'}),
    snippetCompletion('saveState("${navigator}", ${value})',{label:'saveState',type:'function',info:'Persist up to 32 KB JSON; ten state ids per hook/website/group. Unavailable in previews.'}),
    snippetCompletion('clearState("${navigator}")',{label:'clearState',type:'function',info:'Remove remembered state for this hook, website and group.'}),
    snippetCompletion('show({id:"${output}",title:"${Hook output}",content:{type:"markdown",text:"${# Results}"},reveal:true})',{label:'show',type:'function',info:'Create or replace an output panel. reveal is optional.'}),
    snippetCompletion('update({id:"${output}",title:"${Hook output}",content:{type:"json",value:${data}}})',{label:'update',type:'function',info:'Update a panel by id without rerunning the hook.'}),
    snippetCompletion('onAction("${refresh}",async payload=>{\n  ${handler}\n})',{label:'onAction',type:'function',info:'Register a handler for a declared panel action in this hook run.'}),
    snippetCompletion('close("${output}")',{label:'close',type:'function',info:'Remove this hook’s panel by id.'}),
  ],
  notes: [
    snippetCompletion(note, {
      label: 'create',
      type: 'function',
      detail: '({ title, body }) → Promise',
      info: 'Saves a Markdown note and creates an unread Activity linked to it. Use await to wait for saving.',
    }),
  ],
  page: [
    ...['reload', 'back', 'forward', 'stop'].map((label) => snippetCompletion(`${label}()`, { label, type: 'function', detail: '()' })),
    snippetCompletion('getIdleState({idleMs:60000})', {label:'getIdleState',type:'function',info:'Browser-owned user/AI attention and active-work status for this tab. No page data or other tab identities.'}),
    snippetCompletion('reloadIfIdle({idleMs:60000,signal:context.signal})', {label:'reloadIfIdle',type:'function',info:'Rechecks native idle state, scope and unsaved form edits immediately before dispatch. Does not focus or bypass beforeunload.'}),
  ],
  document: [
    snippetCompletion('querySelector("${selector}")', {
      label: 'querySelector',
      type: 'function',
      detail: '(selector) → Element | null',
    }),
    snippetCompletion('querySelectorAll("${selector}")', {
      label: 'querySelectorAll',
      type: 'function',
      detail: '(selector) → NodeList',
    }),
    snippetCompletion('getElementById("${id}")', {
      label: 'getElementById',
      type: 'function',
      detail: '(id) → Element | null',
    }),
    { label: 'title', type: 'property', detail: 'string' },
    { label: 'body', type: 'property', detail: 'HTMLElement' },
  ],
};
const fields: Record<string, Completion[]> = {
  activity: [
    snippetCompletion('title: "${Alert title}"', {
      label: 'title',
      type: 'property',
      detail: 'required string',
      info: 'A short title, up to 120 characters.',
    }),
    snippetCompletion('message: "${What changed}"', {
      label: 'message',
      type: 'property',
      detail: 'optional string',
      info: 'Details, up to 2,000 characters.',
    }),
    {
      label: 'url',
      type: 'property',
      apply: 'url: context.url',
      detail: 'optional HTTP(S) URL',
      info: 'Open this page when the Activity is clicked.',
    },
  ],
  notes: [
    snippetCompletion('title: "${Note title}"', {
      label: 'title',
      type: 'property',
      detail: 'required string',
    }),
    snippetCompletion('body: "${Markdown content}"', {
      label: 'body',
      type: 'property',
      detail: 'Markdown string',
    }),
  ],
};
const root = [
  ...members.context.map((item) => ({ ...item, boost: 5 })),
  {
    label: 'context',
    type: 'variable',
    boost: 10,
    info: 'Kudium hook API: activity, notes, page controls, DOM, logging and approved notifications.',
  },
  snippetCompletion(`await context.activity.${activity};`, {
    label: 'activity alert',
    type: 'function',
    detail: 'Create an Activity',
    boost: 10,
  }),
  snippetCompletion(`await context.notes.${note};`, {
    label: 'save note',
    type: 'function',
    detail: 'Save a note with an Activity link',
    boost: 10,
  }),
];

/** Adds hook API knowledge alongside standard JavaScript and local variables. */
export function hookCompletions(
  context: CompletionContext
): CompletionResult | null {
  const node = syntaxTree(context.state).resolveInner(context.pos, -1);
  for (let current = node; current; current = current.parent!) {
    if (
      /^(String|TemplateString|RegExp|LineComment|BlockComment)$/.test(
        current.name
      )
    )
      return null;
  }
  const prefix = context.state.sliceDoc(0, context.pos);
  const match = /(?:([\w$]+(?:\.[\w$]+)*)\.)?([\w$]*)$/.exec(prefix);
  if (!match) return null;
  const from = context.pos - match[2].length;
  if (match[1]) {
    const owner = match[1].replace(/^context\./, '');
    return members[owner]
      ? { from, options: members[owner], validFor: /^[\w$]*$/ }
      : null;
  }
  for (let current = node; current; current = current.parent!) {
    if (current.name !== 'ObjectExpression') continue;
    const call =
      current.parent?.name === 'ArgList' ? current.parent.parent : null;
    if (call?.name !== 'CallExpression' || !call.firstChild) break;
    const method = context.state
      .sliceDoc(call.firstChild.from, call.firstChild.to)
      .replace(/\s/g, '');
    const kind = /^(?:context\.)?(activity|notes)\.create$/.exec(method)?.[1];
    if (
      kind &&
      /(?:^\{\s*|,\s*)$/.test(context.state.sliceDoc(current.from, from))
    )
      return { from, options: fields[kind], validFor: /^[\w$]*$/ };
    break;
  }
  return context.explicit || match[2]
    ? { from, options: root, validFor: /^[\w$]*$/ }
    : null;
}
