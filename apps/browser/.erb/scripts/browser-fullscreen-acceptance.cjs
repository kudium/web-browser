const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { screen, WebContentsView } = require('electron');

module.exports = async ({ main, evaluate, out, url }) => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (check, label) => {
    for (let i = 0; i < 200; i++) {
      if (await check()) return;
      await wait(40);
    }
    throw new Error('Timed out waiting for ' + label);
  };
  const tab = { id:'full', name:'Website', url:url+'/full', sessionId:'group', sessionName:'Group', spaceId:'default', icon:'' };
  await evaluate(main, `localStorage.setItem('user_apps', ${JSON.stringify(JSON.stringify([tab]))});localStorage.setItem('user_last_app_id','full');undefined`);
  main.reload();
  const current = () => main.contentView.children.find(view => view instanceof WebContentsView &&
    view.getVisible() && view.webContents.getURL() === tab.url);
  await until(current, 'visible website');
  const page = current();
  const contents = page.webContents;
  // BrowserWindow.capturePage captures the chrome, not the native website.
  // Check both renderers so a surviving tab bar cannot mask a blank page.
  const checkPage = async label => {
    await until(async () => {
      const image = await contents.capturePage({x:40,y:40,width:540,height:180});
      const pixels = image.toBitmap();
      let dark = 0, light = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i+3] !== 255) continue;
        if (pixels[i+1] > 215) light++;
        if (pixels[i+1] < 130) dark++;
      }
      return dark > 80 && light > 1000;
    }, label + ' website text and background');
  };
  const displays = screen.getAllDisplays();
  let hides = 0;
  main.on('hide', () => { hides++; });
  for (const [index, display] of displays.entries()) {
    main.setBounds({x:display.workArea.x + 40, y:display.workArea.y + 45, width:1020, height:740});
    await until(() => screen.getDisplayMatching(main.getBounds()).id === display.id, 'target display');
    await wait(400);
    const original = main.getBounds();
    const normal = page.getBounds();
    assert(normal.x > 0 && normal.y > 0, 'Browser controls above and beside the page');
    const initial = hides;
    main.focus();
    contents.focus();
    await contents.executeJavaScript('document.documentElement.requestFullscreen()', true);
    await until(() => page.getBounds().x === 0 && page.getBounds().y === 0 &&
      page.getBounds().width === display.bounds.width && page.getBounds().height === display.bounds.height, 'whole display');
    assert(main.isVisible() && current() === page);
    assert.equal(screen.getDisplayMatching(main.getBounds()).id, display.id);
    assert(await contents.executeJavaScript('!!document.fullscreenElement'));
    await checkPage('fullscreen');
    contents.sendInputEvent({type:'keyDown', keyCode:'Escape'});
    contents.sendInputEvent({type:'keyUp', keyCode:'Escape'});
    await until(async () => !(await contents.executeJavaScript('!!document.fullscreenElement')) &&
      JSON.stringify(main.getBounds()) === JSON.stringify(original) &&
      JSON.stringify(page.getBounds()) === JSON.stringify(normal), 'restored window and website');
    assert.equal(hides,initial,'Website transitions must not hide the window');
    assert(main.isVisible() && current() === page);
    assert(await evaluate(main, "['.browser-chrome','.workspace-sidebar'].every(selector => document.querySelector(selector)?.getBoundingClientRect().height > 0)"));
    await checkPage('restored');
    fs.writeFileSync(path.join(out,'website-'+index+'.png'),(await contents.capturePage()).toPNG());
    fs.writeFileSync(path.join(out,'restored-'+index+'.png'),(await main.capturePage()).toPNG());
    if (process.platform === 'darwin' && display.id !== screen.getPrimaryDisplay().id) {
      // Reproduce a wrong-display return without switching the user's macOS Space.
      const primary = screen.getPrimaryDisplay().workArea;
      main.emit('enter-full-screen');
      main.setBounds({ ...original, x: primary.x + 12, y: primary.y + 12 });
      assert.equal(screen.getDisplayMatching(main.getBounds()).id, screen.getPrimaryDisplay().id);
      main.emit('leave-full-screen');
      await until(() => JSON.stringify(main.getBounds()) === JSON.stringify(original), 'secondary display correction');
      console.log('PASS: corrected wrong-display exit to', original);
    }
    console.log('PASS: website fullscreen and browser restoration on',display.bounds);
  }
};
