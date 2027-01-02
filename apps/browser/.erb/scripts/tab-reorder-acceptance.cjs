const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async ({ main, evaluate, out, url, nativeMenu }) => {
  const run = (code) => evaluate(main, code);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const tabs = ['Research', 'Typography', 'Reading', 'Design'].map(
    (name, i) => ({
      id: 't' + i,
      sessionId: i < 2 ? 'studio' : 'work',
      sessionName: i < 2 ? 'Atlas Studio' : 'Work',
      name,
      customName: name,
      groupDisplay: 'folder',
      spaceId: 'default',
      pinned: true,
      url: url + '/home',
      icon: '',
    }),
  );
  const spaces = [
    {
      id: 'default',
      name: 'Personal',
      color: 'iris',
      selectedAppId: 't0',
      folders: [],
    },
  ];
  for (const [appearance, width] of [
    ['light', 1160],
    ['dark', 720],
  ]) {
    await run(
      `localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','t0');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-active-space','default');localStorage.setItem('kudiumbrowser-appearance','${appearance}');localStorage.setItem('kudiumbrowser-sidebar-visible-mode','expanded');window.electron.browser.preferences('update',{setupCompleted:true,hoverTabPreviews:false,nestedLinkTabs:true,tabDisplayMode:'horizontal'})`,
    );
    main.setSize(width, 800);
    const reload = async () => {
      const loaded = new Promise((resolve) =>
        main.webContents.once('did-finish-load', resolve),
      );
      main.reload();
      await loaded;
      for (let i = 0; i < 80; i++) {
        if (await run("!!document.querySelector('#page-tab-t1')")) break;
        await wait(50);
      }
      await wait(300);
      await run(`window.row=(mode,id)=>mode==='strip'?document.querySelector('#page-tab-'+id).closest('.horizontal-tab'):mode==='group'?document.querySelector('[data-sidebar-group-id="'+id+'"]'):document.querySelector('.sidebar-group-tab-select[data-sidebar-tab-id="'+id+'"]').closest('.sidebar-group-tab');
     window.fireDrag=(node,type,x,y)=>node.dispatchEvent(new DragEvent(type,{clientX:x,clientY:y,bubbles:true,cancelable:true,dataTransfer:transfer}));
     if(row('group','studio').getAttribute('aria-expanded')!=='true')row('group','studio').click();undefined`);
      await wait(250);
    };
    await reload();
    const point = await run(`(() => {
      const r = row('sidebar','t1').getBoundingClientRect();
      return {x:Math.round(r.x+24), y:Math.round(r.y+r.height/2)};
    })()`);
    main.webContents.sendInputEvent({ type: 'mouseMove', ...point });
    main.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
    main.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
    await run("row('group','studio').focus();undefined");
    await wait(200);
    fs.writeFileSync(
      path.join(out, `tabs-${appearance}-focus-hover.png`),
      (await main.capturePage()).toPNG(),
    );
    main.webContents.sendInputEvent({
      type: 'mouseMove',
      x: width - 20,
      y: 500,
    });
    await run('document.activeElement.blur();undefined');
    async function drag(mode, from, to, side) {
      await run(
        `window.transfer=new DataTransfer();window.source=row('${mode}','${from}');window.targetRow=row('${mode}','${to}');fireDrag(source,'dragstart',source.getBoundingClientRect().x+10,source.getBoundingClientRect().y+12)`,
      );
      await wait(100);
      if (mode === 'strip') {
        await run(
          "targetRow.scrollIntoView({inline:'nearest',behavior:'instant'});undefined",
        );
        await wait(80);
      }
      await run(
        `(()=>{const r=targetRow.getBoundingClientRect();fireDrag(targetRow,'dragover',r.x+r.width*${side === 'right' ? 0.8 : 0.2},r.y+r.height*${side === 'after' ? 0.9 : side === 'nest' ? 0.5 : 0.1})})()`,
      );
      await wait(180);
      fs.writeFileSync(
        path.join(out, `tabs-${appearance}-${mode}-${side}.png`),
        (await main.capturePage()).toPNG(),
      );
      const result = await run(`(()=>{
    const slot=document.querySelector('[data-reorder-slot]');
    if('${side}'==='nest'){
      if(!targetRow.dataset.nestTarget)return 'missing nesting highlight';
      const r=targetRow.getBoundingClientRect();fireDrag(targetRow,'drop',r.x+15,r.y+r.height/2);
    }else{
     if(slot?.dataset.reorderSlot!=='${side}')return 'wrong slot '+slot?.dataset.reorderSlot;
     const r=slot.getBoundingClientRect(),size=parseFloat(slot.style.getPropertyValue('--reorder-size'));
     const x='${side}'==='left'?r.left-4-size/2:'${side}'==='right'?r.right+4+size/2:r.left+20;
     const y='${side}'==='before'?r.top-4-size/2:'${side}'==='after'?r.bottom+4+size/2:r.top+12;
     const hit=document.elementFromPoint(x,y);
     if(hit!==slot)return [x,y,r.toJSON(),hit?.className,slot.className];
     fireDrag(hit,'dragover',x,y);fireDrag(hit,'drop',x,y);
    }
    fireDrag(source,'dragend',0,0);
    return !document.querySelector('[data-reorder-slot]');
   })()`);
      assert.equal(
        result,
        true,
        mode + ' ' + side + ' ' + JSON.stringify(result),
      );
      await wait(300);
    }
    const order = () =>
      run("JSON.parse(localStorage.getItem('user_apps')).map(t=>t.id)");
    await drag('strip', 't0', 't1', 'right');
    assert.deepEqual(await order(), ['t1', 't0', 't2', 't3']);
    await drag('strip', 't0', 't1', 'left');
    assert.deepEqual(await order(), ['t0', 't1', 't2', 't3']);
    await drag('sidebar', 't0', 't1', 'after');
    assert.deepEqual(await order(), ['t1', 't0', 't2', 't3']);
    await drag('sidebar', 't0', 't1', 'before');
    assert.deepEqual(await order(), ['t0', 't1', 't2', 't3']);
    await drag('group', 'studio', 'work', 'after');
    assert.deepEqual(
      await run(
        "[...document.querySelectorAll('.sidebar-apps [data-sidebar-group-id]')].map(e=>e.dataset.sidebarGroupId)",
      ),
      ['work', 'studio'],
    );
    await drag('group', 'studio', 'work', 'before');
    assert.deepEqual(await order(), ['t0', 't1', 't2', 't3']);
    await drag('sidebar', 't1', 't0', 'nest');
    // Nesting inserts before the target in storage. Put the child last in
    // the strip so the Pin action must promote it in both views.
    await drag('strip', 't1', 't0', 'right');
    const togglePin = async (id, label) => {
      await run(
        `row('sidebar','${id}').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));undefined`,
      );
      await wait(120);
      const menu = nativeMenu();
      const action = menu.items.find((item) => item.label === label);
      assert(action?.enabled, label);
      action.click();
      menu.closePopup(main);
      await wait(250);
    };
    const displayed = async (first, last) => {
      for (const mode of ['strip', 'sidebar']) {
        assert(
          await run(
            `!!(row('${mode}','${first}').compareDocumentPosition(row('${mode}','${last}')) & Node.DOCUMENT_POSITION_FOLLOWING)`,
          ),
          `${mode} should display ${first} before ${last}`,
        );
      }
    };
    await displayed('t0', 't1');
    await togglePin('t1', 'Pin');
    await displayed('t1', 't0');
    assert.deepEqual(await order(), ['t0', 't1', 't2', 't3']);
    await run(
      "row('sidebar','t1').querySelector('.sidebar-group-tab-select').focus();undefined",
    );
    main.webContents.sendInputEvent({ type: 'mouseMove', ...point });
    await wait(200);
    fs.writeFileSync(
      path.join(out, `tabs-${appearance}-pin.png`),
      (await main.capturePage()).toPNG(),
    );
    main.setSize(width === 1160 ? 720 : 1160, 800);
    await reload();
    await displayed('t1', 't0');
    fs.writeFileSync(
      path.join(out, `tabs-${appearance}-reload.png`),
      (await main.capturePage()).toPNG(),
    );
    await togglePin('t0', 'Pin');
    await displayed('t0', 't1');
    await drag('sidebar', 't1', 't0', 'before');
    await displayed('t1', 't0');
    await togglePin('t1', 'Unpin');
    await displayed('t0', 't1');
    assert(
      await run("!!row('sidebar','t1').closest('.folder-tab-branch-children')"),
    );
    assert.equal(
      await run(
        "JSON.parse(localStorage.getItem('user_apps')).find(t=>t.id==='t1').parentTabId",
      ),
      't0',
    );
  }
  console.log(
    'PASS Tab strip, expanded groups, nesting, pin order across reloads and group reorder',
  );
};
