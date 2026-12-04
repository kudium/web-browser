(() => {
  const key = 'kudium-new-tab-v1';
  let settings = {theme:'mist',shortcuts:true};
  try { const stored=JSON.parse(localStorage.getItem(key)||'null');if(stored){if(['mist','sage','dusk'].includes(stored.theme))settings.theme=stored.theme;if(typeof stored.shortcuts==='boolean')settings.shortcuts=stored.shortcuts;} } catch {}
  const apply=()=>{document.body.dataset.theme=settings.theme;document.querySelector('#shortcuts').hidden=!settings.shortcuts;document.querySelector('#show-shortcuts').checked=settings.shortcuts;document.querySelectorAll('[data-theme]').forEach(button=>{if(button.tagName==='BUTTON')button.setAttribute('aria-pressed',String(button.dataset.theme===settings.theme));});};
  const save=()=>{apply();try{localStorage.setItem(key,JSON.stringify(settings));}catch{}};
  apply();
  document.querySelector('#customize').addEventListener('click',event=>{const panel=document.querySelector('#settings');panel.hidden=!panel.hidden;event.currentTarget.setAttribute('aria-expanded',String(!panel.hidden));});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'){document.querySelector('#settings').hidden=true;document.querySelector('#customize').setAttribute('aria-expanded','false');}});
  document.querySelectorAll('.themes button').forEach(button=>button.addEventListener('click',()=>{settings.theme=button.dataset.theme;save();}));
  document.querySelector('#show-shortcuts').addEventListener('change',event=>{settings.shortcuts=event.target.checked;save();});
  const embedded=window.parent!==window;
  const open=url=>{if(!embedded)return false;window.parent.postMessage({type:'kudium-new-tab-open',url},'*');return true;};
  document.querySelector('form').addEventListener('submit',event=>{const value=document.querySelector('[name=q]').value.trim();if(!value){event.preventDefault();return;}let url=`https://www.google.com/search?q=${encodeURIComponent(value)}`;try{const parsed=new URL(value.includes('://')?value:`https://${value}`);if(/^(https?:\/\/)?[^\s/]+\.[^\s/]+/.test(value)&&['http:','https:'].includes(parsed.protocol)&&!parsed.username&&!parsed.password)url=parsed.href;}catch{}if(open(url))event.preventDefault();});
  document.querySelectorAll('#shortcuts a').forEach(link=>link.addEventListener('click',event=>{if(!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&event.button===0&&open(link.href))event.preventDefault();}));
})();
