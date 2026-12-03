const assert = require('assert/strict');
module.exports = async ({main,evaluate,url}) => {
  const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
  const until = async expression => {
    for(let i=0;i<150;i++) { if(await evaluate(main,expression)) return; await wait(40); }
    throw new Error('Tab reference timeout: '+expression+' '+JSON.stringify(await evaluate(main,`({button:document.querySelector('[aria-label="Copy link"]')?.outerHTML,menus:[...document.querySelectorAll('[role="menu"]')].map(n=>n.textContent),focus:document.hasFocus()})`)));
  };
  const tabs = ['one','two'].map(id => ({id,sessionId:'group-'+id,sessionName:'Group '+id,spaceId:'default',name:'Same website',url:url+'/theme-fixture',icon:''}));
  await evaluate(main,`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','one');undefined`);
  main.reload();
  await until(`!!document.querySelector('[aria-label="Copy link"]') && !document.querySelector('[aria-label="Copy link"]').disabled`);
  const target = 'kudium://tab/two?group=group-two&space=default';
  await evaluate(main,`window.electron.browser.command({id:'',action:'open-reference',url:${JSON.stringify(target)}});undefined`);
  await until(`localStorage.getItem('user_last_app_id')==='two'`);
  await wait(100);
  assert.equal(await evaluate(main,`localStorage.getItem('user_last_app_id')`),'two','References select the exact group and tab even when page URLs match');
  const site = main.contentView.children.find(view=>!view.webContents.isDestroyed()&&view.webContents.getURL()===tabs[0].url);
  assert(site,'Existing website is loaded');
  await site.webContents.executeJavaScript(`window.open('kudium://tab/one?group=group-one&space=default');undefined`);
  await until(`localStorage.getItem('user_last_app_id')==='one'`);await wait(100);
  assert.equal(await evaluate(main,`localStorage.getItem('user_last_app_id')`),'one','Website links use the same native router');
  assert.equal(site.webContents.getURL(),tabs[0].url,'A reference never replaces a website URL');
  assert.equal((await evaluate(main,`JSON.parse(localStorage.getItem('user_apps'))`)).length,2,'No duplicate tab is created');
  main.webContents.focus();
  await evaluate(main,`(()=>{const input=document.querySelector('input[aria-label="Website address"]');input.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(target)});input.dispatchEvent(new Event('input',{bubbles:true}));})();undefined`);
  await wait(50);
  await evaluate(main,`document.querySelector('input[aria-label="Website address"]').closest('form').requestSubmit();undefined`);
  await until(`localStorage.getItem('user_last_app_id')==='two'`);await wait(100);
  assert.equal(await evaluate(main,`localStorage.getItem('user_last_app_id')`),'two','Pasted references navigate through the address bar');
  await evaluate(main,`window.electron.browser.command({id:'',action:'open-reference',url:'kudium://tab/two?group=wrong&space=default'});undefined`);
  await until(`document.body.textContent.includes('This tab reference is unavailable')`);
  assert.equal(await evaluate(main,`localStorage.getItem('user_last_app_id')`),'two','Missing references preserve the current tab');
  console.log('PASS: native tab reference routing, exact group selection, website links, address-bar navigation, missing-reference feedback and no duplicate tabs.');
};
