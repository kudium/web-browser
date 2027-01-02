const { app, BrowserWindow, WebContentsView, nativeTheme } = require('electron');
const fs = require('fs'); const os = require('os'); const path = require('path'); const assert = require('assert');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-toast-'));
app.setPath('userData', temporary);
require('esbuild').buildSync({entryPoints:['src/main/appToast.ts'],bundle:true,platform:'node',external:['electron'],outfile:path.join(temporary,'toast.cjs')});
const {showAppToast,showCopyForAIToast} = require(path.join(temporary,'toast.cjs'));
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));

async function checkActionLayout(owner, width, theme, evidence) {
  const message = 'Your draft is still here. Check your internet connection and try saving your changes again when you’re back online.';
  await showAppToast(owner, {
    id: 'save-error', type: 'error', title: 'Couldn’t save', message,
    action: { label: 'Try again', run: () => {} },
  });
  const toast = owner.getChildWindows()[0];
  const view = code => toast.webContents.executeJavaScript(code);
  const capture = async state => {
    if (evidence) fs.writeFileSync(path.join(evidence, `${width}-${theme}-error-${state}.png`), (await toast.capturePage()).toPNG());
  };
  const layout = await view(`(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rect = selector => document.querySelector(selector).getBoundingClientRect();
    const icon = rect('#icon'), title = rect('#title'), action = rect('.action');
    const message = document.querySelector('#message'), body = rect('#message');
    return {
      aligned: icon.top === title.top && icon.left === body.left,
      inline: action.left > body.right && action.top < body.bottom && action.bottom > title.top,
      below: action.top > body.bottom,
      lines: body.height / parseFloat(getComputedStyle(message).lineHeight),
      tooltip: message.title,
      color: getComputedStyle(document.querySelector('.action')).backgroundColor,
      point: {x: Math.round(action.x + 8), y: Math.round(action.y + 8)},
    };
  })()`);
  assert(layout.aligned, 'Status icon leads the title, with the message using the full text column');
  assert(width === 800 ? layout.inline : layout.below, 'Action adapts to available width');
  assert.equal(layout.lines, width === 800 ? 2 : 3);
  assert.equal(layout.tooltip, message, 'Full text remains available when truncated');
  await capture('default');
  toast.webContents.sendInputEvent({type:'mouseMove', ...layout.point});
  await wait(80);
  assert.notEqual(await view("getComputedStyle(document.querySelector('.action')).backgroundColor"), layout.color);
  await capture('hover');
  toast.webContents.sendInputEvent({type:'mouseMove', x:1, y:1});
  toast.webContents.focus();
  for (const selector of ['.action', '.dismiss']) {
    toast.webContents.sendInputEvent({type:'keyDown', keyCode:'Tab'});
    toast.webContents.sendInputEvent({type:'keyUp', keyCode:'Tab'});
    await wait(80);
    assert(await view(`document.activeElement.matches('${selector}:focus-visible') && getComputedStyle(document.activeElement).outlineStyle !== 'none'`));
    await capture(selector.slice(1) + '-focus');
  }
  toast.destroy();
}

app.whenReady().then(async()=>{
  const owner = new BrowserWindow({show:true,width:800,height:600});
  const page = new WebContentsView(); owner.contentView.addChildView(page);page.setBounds({x:0,y:40,width:800,height:560});
  await page.webContents.loadURL('data:text/html,<input value="unsaved draft">');
  const before = page.getBounds();
  let acknowledgements=0;
  try {
    await showAppToast(owner,{id:'battery',title:'Low battery',message:'Battery is at 20%. Connect your charger to keep browsing.',tone:'warning',durationMs:120000,onDismiss:()=>{acknowledgements++}});
    const toast = owner.getChildWindows()[0]; assert(toast && toast.isVisible());
    assert.equal(await toast.webContents.executeJavaScript("getComputedStyle(document.querySelector('.remaining')).animationDuration"),'60s','Custom duration is capped at sixty seconds');
    assert.equal(await toast.webContents.executeJavaScript("getComputedStyle(document.querySelector('.countdown')).pointerEvents"),'none','Ring does not block dismiss');
    const closeDesign=await toast.webContents.executeJavaScript(`(()=>{const card=document.getElementById('toast').getBoundingClientRect(),close=document.querySelector('.dismiss').getBoundingClientRect();return{overlap:close.top<card.top&&close.bottom>card.top,inside:close.top>=0&&close.right<=innerWidth,weight:document.querySelector('.close-mark').getAttribute('stroke-width')}})()`);
    assert(closeDesign.overlap&&closeDesign.inside,'Close overlaps top corner without clipping');
    assert.equal(closeDesign.weight,'2','Close mark is bolder');
    assert.deepStrictEqual(page.getBounds(),before,'No page layout change');
    assert.equal(await page.webContents.executeJavaScript('document.querySelector("input").value'),'unsaved draft');
    const state = await toast.webContents.executeJavaScript(`({title:document.getElementById('title').textContent,message:document.getElementById('message').textContent,scroll:document.documentElement.scrollHeight>innerHeight})`);
    assert.equal(state.title,'Low battery'); assert.equal(state.scroll,false);
    const material = await toast.webContents.executeJavaScript(`(() => {
      const style = getComputedStyle(document.getElementById('toast'));
      return {glass:document.body.classList.contains('glass'),background:style.backgroundColor,blur:style.backdropFilter};
    })()`);
    if (material.glass) {
      const alpha=Number(material.background.match(/,\s*([\d.]+)\)$/)?.[1]);
      assert(alpha>0&&alpha<=0.1,'Native glass tint stays below ten percent opacity: '+material.background);
      assert.equal(material.blur,'none','No redundant CSS blur over native material');
      toast.webContents.debugger.attach('1.3');
      await toast.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
      const accessible=await toast.webContents.executeJavaScript("getComputedStyle(document.getElementById('toast')).backgroundColor");
      assert(!accessible.startsWith('rgba'),'Reduced transparency restores opaque surface');
      toast.webContents.debugger.detach();
    }
    const parentBounds=owner.getContentBounds(),bounds=toast.getBounds();
    assert.equal(bounds.x+bounds.width,parentBounds.x+parentBounds.width-32,'Top right placement clears frame and scrollbar');
    const button = await toast.webContents.executeJavaScript(`(()=>{const r=document.querySelector('.dismiss').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
    toast.webContents.sendInputEvent({type:'mouseDown',...button,button:'left',clickCount:1});
    toast.webContents.sendInputEvent({type:'mouseUp',...button,button:'left',clickCount:1});
    await wait(150);assert(toast.isDestroyed(),'Dismiss button closes overlay');
    assert.equal(acknowledgements,1,'Explicit close acknowledges once');
    await showAppToast(owner,{id:'generic',title:'Saved',message:'<script>unsafe</script>',tone:'success',durationMs:150,onDismiss:()=>{acknowledgements++}});
    const next=owner.getChildWindows()[0];
    assert.equal(await next.webContents.executeJavaScript('document.getElementById("message").textContent'),'<script>unsafe</script>','Message is text');
    await wait(250);assert(next.isDestroyed(),'Automatic expiry');
    assert.equal(acknowledgements,1,'Expiry does not acknowledge');
    let actions = 0;
    await showAppToast(owner,{id:'action',title:'Low battery',message:'20% remaining.',action:{label:'Save energy',run:async()=>{actions++}}});
    const actionable=owner.getChildWindows()[0];
    assert.equal(await actionable.webContents.executeJavaScript("getComputedStyle(document.querySelector('.remaining')).animationDuration"),'10s','Action toast gets ten seconds');
    const actionPoint=await actionable.webContents.executeJavaScript(`(()=>{const r=document.querySelector('.action').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
    actionable.webContents.sendInputEvent({type:'mouseDown',...actionPoint,button:'left',clickCount:1});
    actionable.webContents.sendInputEvent({type:'mouseUp',...actionPoint,button:'left',clickCount:1});
    await wait(150);
    assert.equal(actions,1,'Action runs exactly once');
    assert(actionable.isDestroyed(),'Action dismisses toast');
    const reminderActions = [];
    for (let chosen=0; chosen<3; chosen++) {
      await showAppToast(owner,{id:'today-reminder',title:'On your Today list',message:'Review the launch checklist',actions:['Open','Done','Snooze 15m'].map((label,index)=>({label,run:()=>{reminderActions.push(index)}}))});
      const reminder=owner.getChildWindows()[0];
      const layout=await reminder.webContents.executeJavaScript(`(()=>{const buttons=[...document.querySelectorAll('.action')],bounds=buttons.map(button=>button.getBoundingClientRect());return{labels:buttons.map(button=>button.textContent),fits:bounds.every(r=>r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight),point:{x:Math.round(bounds[${chosen}].x+bounds[${chosen}].width/2),y:Math.round(bounds[${chosen}].y+bounds[${chosen}].height/2)}}})()`);
      assert.deepStrictEqual(layout.labels,['Open','Done','Snooze 15m']);assert(layout.fits,'All reminder actions fit');
      reminder.webContents.sendInputEvent({type:'mouseDown',...layout.point,button:'left',clickCount:1});
      reminder.webContents.sendInputEvent({type:'mouseUp',...layout.point,button:'left',clickCount:1});await wait(150);
      assert(reminder.isDestroyed(),'Reminder action closes toast');
    }
    assert.deepStrictEqual(reminderActions,[0,1,2],'Each reminder action routes once');
    for (const width of [800,380,260]) {
      owner.setContentSize(width,600);
      await showAppToast(owner,{id:'storage-layout',title:'Free up space to continue',message:'Device storage is low. Downloads and saving data may fail until you free space.',action:{label:'Storage settings',run:()=>{}}});
      const storage=owner.getChildWindows()[0];
      const layout=await storage.webContents.executeJavaScript(`(()=>{const button=document.querySelector('.action'),r=button.getBoundingClientRect(),s=getComputedStyle(button);return{text:button.textContent,width:r.width,height:r.height,lineHeight:parseFloat(s.lineHeight),display:s.display,clipped:button.scrollWidth>button.clientWidth||button.scrollHeight>button.clientHeight,outside:r.left<0||r.right>innerWidth||r.bottom>innerHeight,scroll:document.documentElement.scrollWidth>innerWidth}})()`);
      assert.equal(layout.text,'Storage settings');assert(['flex','inline-flex'].includes(layout.display),'Action centers its label with flex layout');
      assert(layout.width>90&&layout.height>=28,'Action uses label width and a comfortable target');
      assert(!layout.clipped&&!layout.outside&&!layout.scroll,'Storage action fits without clipping at width '+width+': '+JSON.stringify(layout));
      assert(layout.height<layout.lineHeight*2+12,'Normal action label stays on one line');
      if (width===800) {
        owner.setContentSize(260,600);await wait(120);
        assert.equal(await storage.webContents.executeJavaScript("document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth||document.querySelector('.action').getBoundingClientRect().bottom>innerHeight"),false,'Existing toast remeasures after narrowing its owner');
      }
      storage.destroy();
    }
    owner.setContentSize(800,600);
    const moveListeners = owner.listenerCount('move');
    // Allow all five native windows to load before the first countdown expires.
    const stackDuration = 4000;
    for (let index=0;index<5;index++) await showAppToast(owner,{id:'stack-'+index,title:'Notice '+index,message:'Stacked message',durationMs:stackDuration,onDismiss:()=>{acknowledgements++}});
    const stack=owner.getChildWindows().sort((a,b)=>a.getBounds().y-b.getBounds().y);
    assert.equal(stack.length,5,'All notifications retained');
    assert.equal(stack.filter(item=>item.isVisible()).length,3,'Only three visible');
    assert.equal(owner.listenerCount('move'),moveListeners+1,'Stack shares owner listeners');
    for(let index=1;index<3;index++) assert(stack[index].getBounds().y>=stack[index-1].getBounds().y+stack[index-1].getBounds().height+8,'No overlap: '+JSON.stringify(stack.map(item=>item.getBounds())));
    assert.equal(await stack[0].webContents.executeJavaScript("document.querySelector('.dismiss-all').hidden"),false,'Dismiss all shown');
    await wait(stackDuration + 150);
    assert(stack.slice(0,3).every(item=>item.isDestroyed()),'Visible countdowns expire independently');
    assert(stack.slice(3).every(item=>!item.isDestroyed()&&item.isVisible()),'Queue becomes visible without expiring early');
    await stack[3].webContents.executeJavaScript("document.querySelector('.dismiss-all').click()");
    await wait(100);
    assert(stack.every(item=>item.isDestroyed()),'Dismiss all clears stack');
    assert.equal(acknowledgements,3,'Dismiss all acknowledges both remaining toasts');
    assert.equal(owner.listenerCount('move'),moveListeners,'Listeners cleaned up');
    await showAppToast(owner,{id:'same',title:'First',message:'First',durationMs:5000});
    const replaced=owner.getChildWindows()[0];
    await showAppToast(owner,{id:'same',title:'Updated',message:'Updated',durationMs:5000});
    assert(replaced.isDestroyed(),'Matching ID updates instead of duplicating');
    assert.equal(owner.getChildWindows().length,1);
    for(let index=0;index<4;index++) await showAppToast(owner,{id:'clear-'+index,title:'Clear',message:'Clear',durationMs:5000});
    const pending=owner.getChildWindows();
    await pending[0].webContents.executeJavaScript("document.querySelector('.dismiss-all').click()");
    await wait(100);
    assert(pending.every(item=>item.isDestroyed()),'Dismiss all clears queued notifications too');
    const evidence = process.env.KUDIUM_COPY_FOR_AI_TOAST_EVIDENCE;
    if (evidence) fs.mkdirSync(evidence, {recursive:true});
    for (const theme of ['light','dark']) for (const width of [800,300]) {
      nativeTheme.themeSource = theme;
      owner.setContentSize(width,600);
      await showCopyForAIToast(owner);
      const copied = owner.getChildWindows()[0];
      const layout = await copied.webContents.executeJavaScript(`({title:document.querySelector('#title').textContent,message:document.querySelector('#message').textContent,dark:document.body.classList.contains('dark'),duration:getComputedStyle(document.querySelector('.remaining')).animationDuration,clipped:document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight})`);
      assert.equal(layout.title,'Copied for AI'); assert.equal(layout.message,'Paste the link into your AI chat.');
      assert.equal(layout.dark,theme==='dark'); assert.equal(layout.duration,'3s'); assert(!layout.clipped);
      const bounds = copied.getBounds(), parent = owner.getContentBounds();
      assert(bounds.x>=parent.x&&bounds.x+bounds.width<=parent.x+parent.width,'Copy toast stays inside the owner');
      if (evidence) fs.writeFileSync(path.join(evidence,`${width}-${theme}-default.png`),(await copied.capturePage()).toPNG());
      const point = await copied.webContents.executeJavaScript(`(()=>{const r=document.querySelector('.dismiss').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
      copied.webContents.sendInputEvent({type:'mouseMove',...point}); await wait(100);
      if (evidence) fs.writeFileSync(path.join(evidence,`${width}-${theme}-hover.png`),(await copied.capturePage()).toPNG());
      await copied.webContents.executeJavaScript("document.querySelector('.dismiss').focus()");
      if (evidence) fs.writeFileSync(path.join(evidence,`${width}-${theme}-focus.png`),(await copied.capturePage()).toPNG());
      await showCopyForAIToast(owner);
      assert(copied.isDestroyed(),'Repeated copies replace feedback');
      assert.equal(owner.getChildWindows().length,1,'Copy feedback does not accumulate');
      owner.getChildWindows()[0].destroy();
      await checkActionLayout(owner, width, theme, evidence);
    }
    await showCopyForAIToast(owner);
    const expiring = owner.getChildWindows()[0];
    await wait(3200); assert(expiring.isDestroyed(),'Copy countdown dismisses after three seconds');
    assert.deepStrictEqual(page.getBounds(),before,'Copy feedback preserves the page layout');
    assert.equal(await page.webContents.executeJavaScript('document.querySelector("input").value'),'unsaved draft','Copy feedback preserves page input');
    console.log('PASS native toast: top right, retained webpage/draft, safe message text, real dismiss click, automatic expiry.');
  } finally {owner.destroy();}
}).then(()=>app.quit()).catch(error=>{console.error(error);app.exit(1)});
app.on('will-quit',()=>fs.rmSync(temporary,{recursive:true,force:true}));
