const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
module.exports = async ({main,evaluate,out,folder}) => {
  const run = code => evaluate(main,code);
  const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
  const until = async code => {
    for(let i=0;i<100;i++){if(await run(`Boolean(${code})`))return;await wait(40);}
    throw Error('Timeout: '+code);
  };
  fs.mkdirSync(path.join(folder,'src','nested','folder'),{recursive:true});
  for(let i=0;i<106;i++) fs.writeFileSync(path.join(folder,'src','nested','folder',`very-long-filename-for-horizontal-scroll-${i}.tsx`),'export const label = "Local fixture";\n');
  const originalRead=fs.promises.readdir;
  let delayed=false;
  if(process.argv.includes('--git-slow-discovery')) {
    const directory=fs.realpathSync(path.join(folder,'src'));
    fs.promises.readdir=async (...args)=>{
      const entries=await originalRead(...args);
      if(String(args[0])===directory&&!delayed){delayed=true;await wait(4250);}
      return entries;
    };
  }
  try {
    await run(`document.querySelector('.developer-git [aria-label="Refresh Git"]').click();undefined`);
    await until(`document.querySelector('.developer-git-tree').textContent.includes('108')`);
    await until(`!document.querySelector('.developer-git [aria-label="Refresh Git"]').disabled`);
    if(process.argv.includes('--git-slow-discovery')) { assert(delayed,'Exercises a directory read beyond the old discovery deadline');await wait(500); }
    assert(await run(`![...document.querySelectorAll('.developer-git-notice,.developer-git-receipt')].some(node=>/Repository (search|discovery)/.test(node.textContent))`),'Discovery does not add a banner');
  } finally { fs.promises.readdir=originalRead; }
  const results=[];
  for(const width of [760,1160,1600]) for(const height of [420,700]) {
    main.setSize(width,height);await wait(150);
    for(const appearance of ['light','dark']) {
      await run(`localStorage.setItem('kudiumbrowser-appearance',${JSON.stringify(appearance)});window.dispatchEvent(new Event('kudiumbrowser-appearance-change'));undefined`);
      await wait(100);
      await run(`[...document.querySelectorAll('.developer-git-tree-label[aria-expanded=false]')].filter(n=>n.textContent.includes('Atlas Git')).forEach(n=>n.click());undefined`);
      await until(`document.querySelector('.developer-git-tree-label[title]') || [...document.querySelectorAll('.developer-git-tree-label')].some(n=>n.textContent.startsWith('src'))`);
      for(const name of ['src','nested','folder']) {
        await run(`[...document.querySelectorAll('.developer-git-tree-label[aria-expanded=false]')].find(n=>n.textContent.startsWith(${JSON.stringify(name)}))?.click();undefined`);
        await run(`document.querySelector('.developer-git-tree-viewport').scrollTop+=80;undefined`);
        await wait(50);
      }
      await until(`document.querySelector('.developer-git-tree-label[title*="very-long-filename"]')`);
      const metrics = await run(`(()=>{
        const v=document.querySelector('.developer-git-tree [role=tree]').firstElementChild;
        const ancestors=[];
        for(let node=v;node&&node!==document.body;node=node.parentElement){const style=getComputedStyle(node);ancestors.push({class:node.className,role:node.getAttribute('role'),width:node.clientWidth,height:node.clientHeight,scrollWidth:node.scrollWidth,scrollHeight:node.scrollHeight,x:style.overflowX,y:style.overflowY});}
        return {ancestors,scrolling:ancestors.filter(n=>(['auto','scroll'].includes(n.x)&&n.scrollWidth>n.width+1)||(['auto','scroll'].includes(n.y)&&n.scrollHeight>n.height+1))};
      })()`);
      results.push({width,height,appearance,...metrics});
      fs.writeFileSync(path.join(out,'git-scroll-layout.json'),JSON.stringify(results,null,2));
      fs.writeFileSync(path.join(out,`git-scroll-layout-${width}-${height}-${appearance}.png`),(await main.capturePage()).toPNG());
      if(!process.argv.includes('--git-scroll-diagnose')) {
        assert.equal(metrics.scrolling.length,1,'Exactly one changes-list scroll owner');
        for(const container of metrics.ancestors.filter(n=>/developer-git-(changes|preview)-pane|developer-sidebar-pages/.test(n.class))) assert.equal(container.x,'hidden','Layout wrappers do not own horizontal scrolling');
        await run(`document.querySelector('.developer-git-tree-viewport').scrollTop=500;undefined`);
        await wait(60);
        await run(`document.querySelector('.developer-git-tree-viewport').scrollLeft=10000;undefined`);
        await wait(60);
        assert(await run(`document.querySelector('.developer-git-tree-viewport').scrollLeft>0 && document.querySelector('.developer-git-tree-viewport').scrollTop>0`),'The same list viewport scrolls both axes');
        const safe=await run(`(()=>{const v=document.querySelector('.developer-git-tree-viewport'),edge=v.getBoundingClientRect().left+v.clientWidth;return [...v.querySelectorAll('.developer-git-move')].every(b=>b.getBoundingClientRect().right<=edge);})()`);
        if(!safe) console.log(await run(`(()=>{const v=document.querySelector('.developer-git-tree-viewport');return {client:v.clientWidth,scrollWidth:v.scrollWidth,left:v.scrollLeft,bounds:v.getBoundingClientRect().toJSON(),buttons:[...v.querySelectorAll('.developer-git-move')].map(b=>({label:b.getAttribute('aria-label'),rect:b.getBoundingClientRect().toJSON(),padding:getComputedStyle(b.parentElement).paddingRight})).filter(b=>b.rect.right>v.getBoundingClientRect().left+v.clientWidth)};})()`));
        assert(safe,'Actions stay inside the native scrollbar gutter');
        fs.writeFileSync(path.join(out,`git-scroll-layout-${width}-${height}-${appearance}-scrolled.png`),(await main.capturePage()).toPNG());
        await run(`document.querySelector('.developer-git-tree-viewport').scrollLeft=0;document.querySelector('.developer-git-tree-viewport').scrollTop=0;undefined`);
        await wait(40);
        await run(`document.querySelector('.developer-git-tree-label[title="src/app.ts"]').click();undefined`);
        await until(`document.querySelector('.developer-git-diff-code')`);
        const nested=await run(`['.developer-git-preview-pane','.developer-git-changes-pane','.developer-git-file-pane','.developer-sidebar-pages'].map(selector=>({selector,x:getComputedStyle(document.querySelector(selector)).overflowX,y:getComputedStyle(document.querySelector(selector)).overflowY}))`);
        assert(nested.every(n=>n.x==='hidden'&&n.y==='hidden'),'Opening a diff does not create ancestor scrollbars');
        assert(await run(`[...document.querySelectorAll('.diff-unified .diff-line')].every(row=>[...row.querySelectorAll('.diff-gutter')].filter(g=>getComputedStyle(g).display!=='none').length===1)`),'Combined preview shows one line-number gutter per row');
        await run(`document.querySelector('.developer-git-tree-viewport').scrollLeft=10000;undefined`);
        fs.writeFileSync(path.join(out,`git-scroll-layout-${width}-${height}-${appearance}-diff.png`),(await main.capturePage()).toPNG());
        await run(`document.querySelector('[aria-label="Close diff"]').click();undefined`);
        await until(`!document.querySelector('.developer-git-diff-code')`);
        await run(`document.querySelector('.developer-git-tree-viewport').scrollLeft=0;undefined`);
      }
    }
  }
  fs.writeFileSync(path.join(out,'git-scroll-layout.json'),JSON.stringify(results,null,2));
  console.log('PASS: full browser Commit page has one list scroll owner, working horizontal/vertical scrolling and safe actions in short/tall and narrow/wide layouts, light/dark. Evidence: '+out);
};
