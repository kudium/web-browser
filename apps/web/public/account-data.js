(() => {
  const root = document.querySelector('[data-account-data]');
  if (!root) return;
  const $ = selector => root.querySelector(selector);
  const status = $('[data-data-status]'), list = $('[data-data-list]'), detail = $('[data-data-detail]');
  const recovery = $('[data-data-recovery]'), search = $('[data-data-search]'), source = $('[data-data-source]');
  const refresh = $('[data-data-refresh]'), mobileNavigation = $('[data-workspace-navigation]');
  const categories = {
    notes:'Notes', workspace:'Apps & tabs', hooks:'Page hooks', personal:'Personal details', forms:'Saved forms',
    documents:'Documents', passwords:'Passwords', storage:'Storage', devices:'Devices & sign-in'
  };
  // What each Clear button removes, and the browser's own names for the sync options that would upload it again.
  const personalOption = 'Personal details, forms & documents';
  const clearing = {
    notes:{what:'your notes',options:['Personal notes']},
    workspace:{what:'your spaces, apps and tabs',options:['Spaces, folders & favorites','Open tabs']},
    hooks:{what:'your page hooks',options:['Spaces, folders & favorites']},
    personal:{what:'your personal details',options:[personalOption]},
    forms:{what:'your saved forms',options:[personalOption]},
    documents:{what:'your documents',options:[personalOption]},
    passwords:{what:'your saved passwords',options:['Saved passwords',personalOption]},
    all:{what:'everything synced to your account, including passwords and documents',options:['Kudium Browser Account']}
  };
  const clearButton = $('[data-data-clear]'), dialog = $('[data-clear-dialog]'), clearConfirm = $('[data-clear-confirm]'), clearCancel = $('[data-clear-cancel]');
  const vaultCategories = ['personal','forms','documents','passwords'];
  let records = [], entries = [], unreadable = 0, clearTarget = null, category = 'notes', selected = null, busy = false, loading = false, dirty = false, pending = null, loadError = null;
  const isDataView = () => !['storage','devices'].includes(category);
  const node = (tag, text, className) => { const element=document.createElement(tag); if(text!==undefined)element.textContent=text; if(className)element.className=className; return element; };
  // Loading is announced but not shown: the list and refresh button already show it.
  const message = (text, quiet = false) => { status.textContent=text; status.classList.toggle('sr-only', quiet); };
  const button = (text, className = '') => { const element=node('button',text,`account-button ${className}`.trim()); element.type='button'; return element; };
  const icon = name => root.querySelector(`[data-data-category="${name}"] svg`).cloneNode(true);
  const deviceLabel = id => `Device ${String(id || 'unknown').slice(-6)}`;
  const titleOf = entry => entry.category==='hooks' ? new URL(entry.item.origin).hostname : entry.item.title || entry.item.name || 'Untitled';
  const workspaceItems = record => { const items=new Map();(record.value.openTabs || []).forEach(item=>items.set(item.id,item));(record.value.workspace?.apps || []).forEach(item=>items.set(item.id,item));return [...items.values()]; };
  const dateLabel = value => { const date=new Date(value); return Number.isFinite(date.getTime()) && value ? date.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}) : ''; };
  const excerpt = entry => entry.category==='notes' ? (entry.item.notes || 'Empty note').replace(/\s+/g,' ') : entry.category==='hooks' ? `${entry.item.config.hooks?.length || 0} named ${(entry.item.config.hooks?.length || 0)===1?'hook':'hooks'} · CSS & scripts` : entry.item.document?.name || entry.item.origin || entry.item.homeUrl || entry.item.url || '';
  async function request(path, options = {}) {
    const response=await fetch(`/api/account-data/${path}`,{credentials:'same-origin',redirect:'error',...options});
    const result=await response.json().catch(()=>({}));
    if(!response.ok){
      const error=new Error(response.status===409 ? 'This backup changed on another device. Keep your edits, then refresh to load the latest version.' : response.status===401 ? 'Your session expired. Sign in again.' : response.status===503 ? 'Cloud data is not available yet. Please try again later.' : 'Unable to load or save your data. Please try again.');
      if(result.error==='incorrect_recovery_key')error.message='That recovery key does not match your existing backups.';
      error.code=result.error;error.status=response.status;throw error;
    }
    return result;
  }
  function rebuildEntries() {
    entries=[];
    for(const record of records){
      if(record.category==='passwords' && records.some(other=>other.category==='personal' && other.value.deviceId===record.value.deviceId))continue;
      const items=['notes','personal','passwords'].includes(record.category) ? record.value.items : workspaceItems(record);
      items.forEach(item=>{const view=record.category==='personal' ? item.kind==='login'?'passwords':item.document?'documents':item.origin && item.fields?.length?'forms':'personal' : record.category;entries.push({key:JSON.stringify([record.id,view,item.id]),category:view,record,item});});
      if(record.category==='workspace') (record.value.workspace?.developer || []).forEach(item=>entries.push({key:JSON.stringify([record.id,'hooks',item.spaceId,item.sessionId,item.origin]),category:'hooks',record,item}));
    }
    for(const button of root.querySelectorAll('[data-data-category]')){
      button.setAttribute('aria-current',button.dataset.dataCategory===category?'page':'false');
      const count=button.querySelector('[data-data-count]');if(count)count.textContent=loadError&&!records.length?'':String(entries.filter(entry=>entry.category===button.dataset.dataCategory).length);
    }
    mobileNavigation.value=category;
    const previous=source.value;
    source.replaceChildren(new Option('All devices','all'));
    [...new Set(records.map(record=>record.value.deviceId))].forEach(id=>source.append(new Option(deviceLabel(id),id)));
    source.value=[...source.options].some(option=>option.value===previous)?previous:'all';
    source.closest('.cloud-source-filter').hidden=source.options.length<=2;
  }
  function filtered() {
    const query=search.value.trim().toLocaleLowerCase();
    return entries.filter(entry=>entry.category===category && (source.value==='all'||entry.record.value.deviceId===source.value) && (!query || `${titleOf(entry)} ${excerpt(entry)} ${entry.item.sessionName || ''} ${(entry.item.config?.hooks || []).map(hook=>`${hook.name || ''} ${hook.path || ''}`).join(' ')}`.toLocaleLowerCase().includes(query)));
  }
  function empty(title,text,action) {
    const box=node('div',undefined,'cloud-empty'),mark=node('span',undefined,'account-mark');
    mark.append(icon(category));box.append(mark,node('h3',title),node('p',text));if(action)box.append(action);list.append(box);
  }
  function link(text,href) { const element=node('a',text,'account-button');element.href=href;return element; }
  function renderEmpty() {
    if(loading){for(let row=0;row<5;row++)list.append(node('div',undefined,'cloud-skeleton'));return;}
    if(loadError){
      const expired=loadError.status===401,retry=expired?link('Sign in','/sign-in'):button('Try again');
      if(!expired)retry.addEventListener('click',()=>navigate(load));
      empty('Unable to load your data',loadError.status===401||loadError.status===503?loadError.message:'Check your connection and try again.',retry);return;
    }
    if(search.value.trim()||source.value!=='all'){
      const clear=button('Clear filters');clear.addEventListener('click',()=>{search.value='';source.value='all';renderList();search.focus();});
      empty('No matches','Try a different search or device.',clear);return;
    }
    empty(`No ${categories[category].toLowerCase()} yet`,vaultCategories.includes(category)?'In Kudium Browser, open Preferences → Sync, turn on Personal details, forms & documents, then choose Unlock & sync personal data.':'Turn on sync in Kudium Browser to see them here.',link('Set up sync','/docs#sync'));
  }
  function renderList() {
    if(!isDataView())return;
    list.replaceChildren();
    // With nothing to preview, one message fills the panel instead of two.
    root.classList.toggle('cloud-nothing',!entries.some(entry=>entry.category===category));
    clearButton.hidden=!entries.some(entry=>entry.category===category);
    clearButton.title=`Clear all ${categories[category].toLowerCase()}`;clearButton.setAttribute('aria-label',clearButton.title);
    const visible=filtered();
    if(!visible.length){renderEmpty();return;}
    if(visible.length!==entries.filter(entry=>entry.category===category).length)list.append(node('p',`${visible.length} ${visible.length===1?'result':'results'}`,'cloud-list-count'));
    const manyDevices=source.options.length>2;
    visible.forEach(entry=>{
      const row=node('button',undefined,'cloud-item');row.type='button';row.setAttribute('aria-pressed',String(selected===entry.key));
      const heading=node('strong');heading.append(node('span',titleOf(entry)));
      if(entry.item.sensitive)heading.append($('[data-protected-icon]').content.cloneNode(true),node('span','Protected','sr-only'));
      row.append(heading,node('span',excerpt(entry),'cloud-item-excerpt'));
      if(manyDevices)row.append(node('span',deviceLabel(entry.record.value.deviceId),'cloud-item-meta'));
      row.addEventListener('click',()=>navigate(()=>{selected=entry.key;renderList();renderDetail();root.classList.add('cloud-detail-open');if(matchMedia('(max-width: 900px)').matches)detail.focus();else list.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});}));list.append(row);
    });
  }
  function navigate(action) {
    if(busy)return;
    if(!dirty){action();return;}
    pending=action;
    const guard=detail.querySelector('.cloud-unsaved');
    if(guard){guard.hidden=false;guard.querySelector('button').focus({preventScroll:true});guard.scrollIntoView({block:'nearest'});}
  }
  function field(form,label,value,multiline=false) {
    const wrapper=node('label',undefined,'account-data-field');wrapper.append(node('span',label));
    const input=node(multiline?'textarea':'input');input.value=value||'';if(multiline)input.rows=10;else input.type='text';wrapper.append(input);form.append(wrapper);return input;
  }
  /** One labelled value. Secrets stay masked until the person reveals them. */
  function valueRow(label,value,secret=false) {
    const row=node('div',undefined,'cloud-value'),info=node('div'),text=node('p',secret?'••••••••':value);
    info.append(node('span',label),text);row.append(info);
    if(secret){const reveal=button('Reveal');let shown=false;reveal.setAttribute('aria-label',`Reveal ${label}`);reveal.addEventListener('click',()=>{shown=!shown;text.textContent=shown?value:'••••••••';reveal.textContent=shown?'Hide':'Reveal';reveal.setAttribute('aria-label',`${shown?'Hide':'Reveal'} ${label}`);});row.append(reveal);}
    return row;
  }
  function renderDetail() {
    if(!isDataView())return;
    detail.replaceChildren();detail.classList.remove('cloud-editing');dirty=false;pending=null;
    const entry=entries.find(item=>item.key===selected);
    if(!entry)return;
    const {record,item}=entry;
    const toolbar=node('div',undefined,'cloud-detail-toolbar'),tools=node('div',undefined,'cloud-detail-tools');
    const back=button(categories[category],'cloud-back');back.addEventListener('click',()=>navigate(()=>{root.classList.remove('cloud-detail-open');list.querySelector('[aria-pressed="true"]')?.focus();}));
    toolbar.append(back,tools);
    const backedUp=dateLabel(record.value.createdAt);
    const metadata=node('p',[deviceLabel(record.value.deviceId),backedUp&&`Backed up ${backedUp}`].filter(Boolean).join(' · '),'cloud-detail-meta');
    detail.append(toolbar,node('h3',titleOf(entry),'cloud-detail-title'),metadata);
    if(category==='hooks'){
      detail.append(node('p','Preview only. Restored hooks stay off until you review them in Developer.','cloud-note'));
      function codeSection(label,config){
        const section=node('section',undefined,'cloud-hook-section');section.append(node('h4',label));
        for(const [key,title] of [['before','Before page load'],['after','After page load'],['css','Custom CSS']]){
          if(!config[key])continue;const block=node('details',undefined,'cloud-code');block.append(node('summary',title),node('pre',config[key]));section.append(block);
        }
        if(section.children.length>1)detail.append(section);
      }
      codeSection('Page defaults',item.config);
      (item.config.hooks||[]).forEach(hook=>codeSection(hook.name || 'Unnamed hook',hook));return;
    }
    const preview=node('div',undefined,'cloud-preview'),values=node('div',undefined,'cloud-values');
    const addValue=(label,value,secret)=>{if(value)values.append(valueRow(label,value,secret));};
    if(vaultCategories.includes(category)){
      addValue('Website',item.origin);
      addValue('Username',item.username);addValue('Password',item.password,true);
      (item.fields || []).forEach(field=>addValue(field.name,field.value,field.secret || item.kind==='payment'));
      addValue('Notes',item.notes,item.sensitive || ['login','payment'].includes(item.kind));
      addValue('Group',item.scope);
      if(item.document){
        addValue(item.document.name,item.document.text,item.sensitive);
        const download=button('Download');
        download.addEventListener('click',()=>{
          const bytes=Uint8Array.from(atob(item.document.content),char=>char.charCodeAt(0));
          const url=URL.createObjectURL(new Blob([bytes],{type:item.document.mime}));
          const link=node('a');link.href=url;link.download=item.document.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        });tools.append(download);
      }
      preview.append(values);detail.append(preview);return;
    }
    if(category==='notes')preview.append(node('p',item.notes || 'This note is empty.','cloud-note-content'));
    else {
      const url=item.homeUrl || item.url,space=record.value.workspace?.spaces.find(space=>space.id===item.spaceId);
      addValue('Address',url);addValue('Group',item.sessionName);addValue('Space',space?.name);preview.append(values);
      const open=link('Open','');open.href=url;open.target='_blank';open.rel='noopener noreferrer';open.setAttribute('aria-label','Open website in a new tab');tools.append(open);
    }
    const form=node('form',undefined,'account-data-editor');form.hidden=true;
    const title=field(form,'Title',item.title || item.name),content=field(form,category==='notes'?'Note':'Website address',category==='notes'?item.notes:item.homeUrl || item.url,category==='notes');
    title.maxLength=category==='notes'?120:256;content.maxLength=category==='notes'?100000:8192;
    if(category==='workspace'){
      content.type='url';content.required=true;content.inputMode='url';content.autocomplete='url';
      const validateAddress=()=>{let valid=false;try{const url=new URL(content.value);valid=['http:','https:'].includes(url.protocol)&&!url.username&&!url.password;}catch{}content.setCustomValidity(valid?'':'Enter an http:// or https:// address without a username or password.');};
      content.addEventListener('input',validateAddress);validateAddress();
    }
    const actions=node('div',undefined,'account-data-actions');
    const save=button('Save changes','cloud-primary');save.type='submit';save.disabled=true;
    const cancel=button('Cancel');
    const edit=button('Edit');
    const remove=button('Delete','cloud-delete');
    const feedback=node('p',undefined,'account-feedback');feedback.setAttribute('role','status');
    const guard=node('div',undefined,'cloud-unsaved');guard.hidden=true;
    guard.append(node('p','You have unsaved changes. Save them before leaving, or discard them.'));
    const discard=button('Discard changes','cloud-danger');
    const stay=button('Keep editing');guard.append(discard,stay);
    discard.addEventListener('click',()=>{dirty=false;const next=pending;pending=null;guard.hidden=true;if(next)next();});
    stay.addEventListener('click',()=>{pending=null;guard.hidden=true;content.focus();});
    form.addEventListener('input',()=>{dirty=title.value!==(item.title||item.name||'') || content.value!==(category==='notes'?(item.notes||''):(item.homeUrl||item.url||''));save.disabled=!dirty;});
    edit.addEventListener('click',()=>{form.hidden=false;preview.hidden=true;tools.hidden=true;deletion.hidden=true;detail.classList.add('cloud-editing');title.focus();});
    cancel.addEventListener('click',()=>navigate(renderDetail));
    const deletion=node('div',undefined,'cloud-delete-confirm');deletion.hidden=true;
    deletion.append(node('strong','Delete from this backup?'),node('p','Other device backups and local copies are kept. This cannot be undone here.'));
    const confirm=button('Delete from backup','cloud-danger');
    const keep=button('Cancel');deletion.append(confirm,keep);
    remove.addEventListener('click',()=>{deletion.hidden=false;confirm.focus();});keep.addEventListener('click',()=>{deletion.hidden=true;remove.focus();});
    async function update(deleting) {
      if(busy||loading)return;let removed=false;busy=true;delete feedback.dataset.error;[save,cancel,edit,remove,confirm,keep,title,content].forEach(control=>control.disabled=true);feedback.textContent=deleting?'Deleting…':'Saving…';
      try{
        const result=await request(`records/${encodeURIComponent(record.id)}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:record.revision,itemId:item.id,...(deleting?{remove:true}:{title:title.value,...(category==='notes'?{notes:content.value}:{url:content.value})})})});
        // Keep the saved state even if the follow-up refresh fails.
        record.revision=result.revision || record.revision;
        if(deleting){if(record.category==='notes')record.value.items=record.value.items.filter(saved=>saved.id!==item.id);else{if(record.value.workspace)record.value.workspace.apps=record.value.workspace.apps.filter(saved=>saved.id!==item.id);if(record.value.openTabs)record.value.openTabs=record.value.openTabs.filter(saved=>saved.id!==item.id);}removed=true;root.classList.remove('cloud-detail-open');}
        else{if('name' in item)item.name=title.value;else item.title=title.value;if(category==='notes')item.notes=content.value;else if('homeUrl' in item)item.homeUrl=content.value;else item.url=content.value;}
        dirty=false;const next=pending;pending=null;rebuildEntries();if(removed)selected=firstKey();renderList();renderDetail();message(deleting?'Deleted from this cloud backup.':'Saved to this cloud backup.');busy=false;if(next)next();
      }catch(error){feedback.dataset.error='true';feedback.textContent=error.message;}finally{busy=false;[cancel,edit,remove,confirm,keep,title,content].forEach(control=>control.disabled=false);save.disabled=!dirty;}
    }
    form.addEventListener('submit',event=>{event.preventDefault();if(form.reportValidity())update(false);});confirm.addEventListener('click',()=>update(true));
    actions.append(save,cancel);form.append(actions,guard);tools.append(edit,remove);
    detail.append(deletion,preview,form,feedback);
  }
  const firstKey = () => filtered()[0]?.key || null;
  async function load() {
    if(busy||loading)return;
    loading=true;refresh.disabled=true;detail.inert=true;message('Loading your synced data…',true);list.setAttribute('aria-busy','true');
    if(!entries.length)renderList();
    try{({records,unreadable}=await request('records'));loadError=null;}
    catch(error){loadError=error;}
    loading=false;refresh.disabled=false;detail.inert=false;list.setAttribute('aria-busy','false');
    const locked=loadError?.code==='recovery_key_required';
    recovery.hidden=!locked;root.classList.toggle('cloud-locked',locked);
    rebuildEntries();if(!entries.some(entry=>entry.key===selected))selected=firstKey();if(!selected)root.classList.remove('cloud-detail-open');
    renderList();renderDetail();
    // A failed refresh keeps the loaded data and says so; a failed first load fills the panel.
    const missing=!loadError&&unreadable?`${unreadable} cloud ${unreadable===1?'backup':'backups'} can’t be shown here. The data on your devices is safe.`:'';
    message(loadError?.message || missing || 'Up to date.',missing?false:!loadError||locked||!entries.length);
  }
  async function loadStorage() {
    try{
      const storage=await request('usage'),meter=$('.account-storage-track');
      $('[data-storage-used]').textContent=storage.used;$('[data-storage-share]').textContent=storage.share;$('[data-storage-records]').textContent=storage.records;$('[data-clear-all]').disabled=storage.empty;
      meter.setAttribute('aria-valuenow',storage.percent);meter.setAttribute('aria-valuetext',`${storage.used} of ${storage.capacity} used`);meter.querySelector('rect').setAttribute('width',`${storage.percent}%`);
    }catch{/* Keep the figures the page was loaded with. */}
  }
  function askToClear(target) {
    if(busy||loading)return;
    clearTarget=target;const {what,options}=clearing[target],all=target==='all',label=categories[target]?.toLowerCase();
    $('[data-clear-title]').textContent=all?'Clear all cloud data?':`Clear ${label} from the cloud?`;
    $('[data-clear-description]').textContent=`This permanently deletes ${what}${all?'':' from the cloud backups of all your devices'}. It can’t be undone.`;
    $('[data-clear-options]').replaceChildren(...options.flatMap((option,index)=>[...(index?[' and ']:[]),node('strong',option)]));
    $('[data-clear-feedback]').textContent='';$('[data-clear-all-feedback]').textContent='';
    clearConfirm.textContent=all?'Clear everything':`Clear ${label}`;dialog.showModal();
  }
  async function clearData() {
    if(busy||loading)return;
    const target=clearTarget,all=target==='all',label=clearConfirm.textContent;
    busy=true;clearConfirm.disabled=clearCancel.disabled=true;clearConfirm.textContent='Clearing…';$('[data-clear-feedback]').textContent='';
    let result;
    try{result=await request('clear',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({category:target})});}
    catch(error){$('[data-clear-feedback]').textContent=error.status===401?error.message:'Your data may not have been cleared. Check your connection and try again.';}
    busy=false;clearConfirm.disabled=clearCancel.disabled=false;clearConfirm.textContent=label;
    if(!result){clearConfirm.focus();return;}
    // Never keep showing data that is gone, even if the reload fails.
    dialog.close();records=[];entries=[];selected=null;
    await Promise.all([load(),loadStorage()]);
    const done=result.skipped?'Some backups could not be read, so they were not cleared. To remove them, use Clear all in Storage.':`${all?'All cloud data':categories[target]} cleared. Your browser data was not changed.`;
    if(all)$('[data-clear-all-feedback]').textContent=done;else{if(!loadError)message(done);(mobileNavigation.offsetParent?mobileNavigation:root.querySelector(`[data-data-category="${category}"]`)).focus();}
  }
  function switchCategory(next){
    navigate(()=>{
      category=next;window.dispatchEvent(new CustomEvent('kudium-workspace-view',{detail:category}));search.value='';root.classList.remove('cloud-detail-open');
      root.classList.toggle('cloud-settings-open',!isDataView());refresh.hidden=!isDataView();if(!isDataView())clearButton.hidden=true;
      if(category==='storage'){$('[data-clear-all-feedback]').textContent='';loadStorage();}
      for(const panel of root.querySelectorAll('[data-workspace-panel]'))panel.hidden=panel.dataset.workspacePanel!==category;
      $('[data-data-heading]').textContent=categories[category];
      $('[data-workspace-footnote]').textContent=vaultCategories.includes(category)?'This is a cloud backup. Change saved information in Kudium Browser, then sync again.':'Changes here update a device’s cloud backup. To use them on your desktop, restore it in Preferences → Sync.';
      search.placeholder=`Search ${categories[category].toLowerCase()}`;search.setAttribute('aria-label',search.placeholder);
      rebuildEntries();selected=firstKey();renderList();renderDetail();message('');
    });
  }
  for(const button of root.querySelectorAll('[data-data-category]'))button.addEventListener('click',()=>switchCategory(button.dataset.dataCategory));
  mobileNavigation.addEventListener('change',()=>{const next=mobileNavigation.value;mobileNavigation.value=category;switchCategory(next);});
  list.addEventListener('keydown',event=>{
    const buttons=[...list.querySelectorAll('.cloud-item')],index=buttons.indexOf(document.activeElement);
    if(index<0||!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,index+(event.key==='ArrowDown'?1:-1)));
    buttons[next].focus();
  });
  if(location.hash==='#devices')switchCategory('devices');
  // Filtering keeps the current editor and unsaved text intact.
  search.addEventListener('input',renderList);source.addEventListener('change',renderList);
  refresh.addEventListener('click',()=>navigate(load));
  clearButton.addEventListener('click',()=>navigate(()=>askToClear(category)));
  $('[data-clear-all]').addEventListener('click',()=>askToClear('all'));
  clearConfirm.addEventListener('click',clearData);clearCancel.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  recovery.addEventListener('submit',async event=>{
    event.preventDefault();const input=recovery.querySelector('input'),button=recovery.querySelector('button');button.disabled=true;
    $('[data-recovery-feedback]').textContent='';try{await request('enroll',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({recoveryKey:input.value.trim()})});input.value='';await load();}catch(error){$('[data-recovery-feedback]').textContent=error.message;input.focus();}finally{button.disabled=false;}
  });
  window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
  window.addEventListener('pagehide',()=>{records=[];entries=[];list.replaceChildren();detail.replaceChildren();recovery.querySelector('input').value='';});
  window.addEventListener('pageshow',event=>{if(event.persisted)load();});
  load();
})();
