import {
  nativeImage,
  type NativeImage,
  type Rectangle,
  type WebContents,
} from 'electron';
import { editingPanels } from './hookPanels';

type Options = {
  view?: 'page' | 'panel' | 'combined' | 'comparison';
  panelId?: string;
  crop?: Rectangle;
  redact?: Rectangle[];
};
export type Shot = {
  png: Buffer;
  preview: string;
  width: number;
  height: number;
};
function inside(r: Rectangle, w: number, h: number) {
  if (
    ![r.x, r.y, r.width, r.height].every(Number.isSafeInteger) ||
    r.x < 0 ||
    r.y < 0 ||
    r.width < 1 ||
    r.height < 1 ||
    r.x + r.width > w ||
    r.y + r.height > h
  )
    throw Error('Rectangle falls outside the capture.');
}
export function compose(images: NativeImage[], options: Options): Shot {
  if (!images.length || images.some((im) => im.isEmpty()))
    throw Error('Wait for content to render before taking a screenshot.');
  const height = Math.min(1600, ...images.map((i) => i.getSize().height));
  const parts = images.map((i) => i.resize({ height }));
  const width = parts.reduce((n, i) => n + i.getSize().width, 0);
  if (!width || width * height > 16000000)
    throw Error('Resize the page before capturing.');
  const raw = Buffer.alloc(width * height * 4);
  let x = 0;
  for (const part of parts) {
    const pixels = part.toBitmap({ scaleFactor: 1 }),
      stride = part.getSize().width * 4;
    if (pixels.length !== stride * height)
      throw Error('Unexpected screenshot scale.');
    for (let y = 0; y < height; y++)
      pixels.copy(raw, y * width * 4 + x, y * stride, (y + 1) * stride);
    x += stride;
  }
  for (const r of options.redact || []) {
    inside(r, width, height);
    for (let y = r.y; y < r.y + r.height; y++)
      raw.fill(
        Buffer.from([30, 30, 30, 255]),
        (y * width + r.x) * 4,
        (y * width + r.x + r.width) * 4,
      );
  }
  let image = nativeImage.createFromBitmap(raw, { width, height });
  if (options.crop) {
    inside(options.crop, width, height);
    image = image.crop(options.crop);
  }
  if (image.getSize().width > 1600) image = image.resize({ width: 1600 });
  const png = image.toPNG();
  if (png.length > 5 * 1024 * 1024)
    throw Error('Screenshot too large. Crop the image first.');
  return {
    png,
    preview:
      'data:image/jpeg;base64,' +
      image
        .resize({ width: Math.min(650, image.getSize().width) })
        .toJPEG(85)
        .toString('base64'),
    ...image.getSize(),
  };
}
export async function captureHook(
  source: WebContents,
  id: string,
  options: Options,
  before?: Shot,
) {
  const view = options.view || 'page';
  const panel = () =>
    editingPanels(source, id).find(
      (e) => e.view && (!options.panelId || options.panelId === e.id),
    )?.view;
  const target = view === 'panel' || view === 'combined' ? panel() : undefined;
  if (!target && ['panel', 'combined'].includes(view))
    throw Error('Open this hook’s panel before capturing it.');
  if (view === 'comparison' && !before)
    throw Error('Capture Original first, then restore the preview.');
  const images = await Promise.all([
    ...(view === 'comparison'
      ? [nativeImage.createFromBuffer(before!.png)]
      : []),
    ...(view === 'panel' ? [] : [source.capturePage()]),
    ...(target ? [target.capturePage()] : []),
  ]);
  if (target && panel() !== target)
    throw Error('Panel changed during capture.');
  return compose(images, options);
}

// Runs in a dedicated isolated world. Only a selector crosses back to the editor.
export function pickElement(
  source: WebContents,
  done: (value: string) => void,
) {
  const execute = (code: string) =>
    source.executeJavaScriptInIsolatedWorld(1027, [{ code }]);
  void execute(`new Promise(resolve=>{
   globalThis.cancelHookPick?.();
   const controller=new AbortController(),opts={capture:true,signal:controller.signal};
   const box=document.createElement('div');
   box.style.cssText='position:fixed;pointer-events:none;outline:2px solid #2684ff;background:#2684ff21;z-index:2147483647';
   document.documentElement.append(box);
   const finish=value=>{controller.abort();box.remove();delete globalThis.cancelHookPick;resolve(value)};
   globalThis.cancelHookPick=()=>finish('');
   window.addEventListener('keydown',e=>{if(e.key==='Escape')finish('')},opts);
   window.addEventListener('pointermove',e=>{
     const r=e.target?.getBoundingClientRect?.();if(!r)return;
     Object.assign(box.style,{top:r.y+'px',left:r.x+'px',width:r.width+'px',height:r.height+'px'});
   },opts);
   window.addEventListener('click',e=>{
     if(!e.isTrusted)return;
     e.preventDefault();e.stopImmediatePropagation();
     const path=[];
     for(let n=e.target;n instanceof Element&&path.length<20;n=n.parentElement){
       if(n.id&&document.querySelectorAll('#'+CSS.escape(n.id)).length===1){path.unshift('#'+CSS.escape(n.id));break}
       path.unshift(CSS.escape(n.localName)+(n.parentElement?':nth-child('+([...n.parentElement.children].indexOf(n)+1)+')':''));
     }
     finish(path.join(' > ').slice(0,1000));
   },opts);
 })`).then(done, () => done(''));
  return () => {
    if (!source.isDestroyed())
      void execute('globalThis.cancelHookPick?.()').catch(() => {});
  };
}
