import { randomUUID } from 'crypto';
import { hookHTMLPresentation } from './hookPanelDocument';
import { hookPanelControlStyles } from './hookPanelStyles';
import type { HookDecoration } from '../browser/hookVisuals';
/** Opaque sandboxed frames expose only visual events and an own-surface restore command. */
export function decorationDocument(scene: HookDecoration, three: string) {
  const fragment =
    scene.renderer === 'html' && scene.content
      ? hookHTMLPresentation(scene.content)
      : undefined;
  const nonce = randomUUID().replace(/-/g, '');
  const csp = `default-src 'none'; script-src 'nonce-${nonce}'; style-src ${fragment ? "'unsafe-inline'" : "'nonce-" + nonce + "'"}; img-src data:; connect-src 'none'; media-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
  const escapeScript = (value: string) =>
    value.replace(/<\/script/gi, '<\\/script');
  const events = JSON.stringify(scene.events || []);
  const bootstrap = `
    const canvas=document.getElementById('${nonce}-canvas');canvas.width=${scene.size?.width || 64};canvas.height=${scene.size?.height || 64};
    const nativeContext=HTMLCanvasElement.prototype.getContext;
    let contexts=0;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      if(type==='webgl'||type==='webgl2'||type==='experimental-webgl'){
        if(${scene.renderer !== 'webgl'}||this!==canvas||contexts>=1)return null;
        const result=nativeContext.call(this,type,...args);if(result)contexts++;return result;
      }
      return nativeContext.call(this,type,...args);
    };
    for(const [name,max] of [['width',canvas.width],['height',canvas.height]]){
      const property=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,name);
      Object.defineProperty(HTMLCanvasElement.prototype,name,{...property,set(value){property.set.call(this,Math.max(1,Math.min(max,Number(value)||1)))}});
    }
    window.OffscreenCanvas=undefined;window.RTCPeerConnection=undefined;window.webkitRTCPeerConnection=undefined;
    const handlers=new Map(),frames=new Map();let serial=0,visible=false,last=0;
    const raf=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
    // One shared animation scheduler capped at 30 fps; paused surfaces schedule no work.
    window.requestAnimationFrame=callback=>{if(frames.size>=32)throw new Error('Too many animation callbacks');const id=++serial;frames.set(id,callback);if(visible&&scheduled===undefined)scheduled=raf(tick);return id;};
    window.cancelAnimationFrame=id=>frames.delete(id);
    let scheduled;
    function tick(time){scheduled=undefined;if(!visible)return;if(time-last>=1000/30){last=time;const next=[...frames];frames.clear();for(const [id,callback]of next)try{callback(time)}catch(_){frames.delete(id)}}if(frames.size&&scheduled===undefined)scheduled=raf(tick);}
    const jobs=new Set();
    function arm(job){if(!visible)return;job.started=performance.now();job.timer=setTimeout(()=>{jobs.delete(job);job.timer=undefined;try{job.callback()}catch(_){}},job.remaining);}
    function after(delay,callback){
      if(!Number.isFinite(delay)||delay<500||delay>30000||typeof callback!=='function')throw new Error('Scene delays must be 500–30000 milliseconds.');
      if(jobs.size>=8)throw new Error('Too many scene timers.');
      const job={remaining:delay,callback,timer:undefined,started:0};jobs.add(job);arm(job);
      return()=>{clearTimeout(job.timer);jobs.delete(job);};
    }
    const allowed=${events};
    function viewport(){return Object.freeze({width:document.documentElement.clientWidth,height:document.documentElement.clientHeight});}
    function resized(){if(visible&&allowed.includes('resize'))for(const callback of handlers.get('resize')||[])try{callback(viewport())}catch(_){}}
    new ResizeObserver(resized).observe(document.documentElement);
    window.scene=Object.freeze({canvas,...(${!!fragment}?{root:document.getElementById('${nonce}-content')}:{}),after,get viewport(){return viewport();},...(${!!scene.surface}?{restore:()=>window.kudiumScene.restore()}:{}),on:(event,callback)=>{if(!allowed.includes(event)||typeof callback!=='function')throw new Error('Undeclared scene event');const list=handlers.get(event)||new Set();list.add(callback);handlers.set(event,list);return()=>list.delete(callback)}});
    window.kudiumScene.onEvent(data=>{
      if(!data||data.kind!=='kudium-scene')return;
      const {type,value}=data;
      if(type==='theme-changed'){for(const key of ['primary','frame'])document.documentElement.style.setProperty('--kudium-'+key,value[key]);document.documentElement.style.setProperty('--kudium-primary-contrast',value.contrast);}
      if(type==='visibility'){const next=!!value;if(next===visible)return;visible=next;for(const job of jobs){if(visible)arm(job);else{clearTimeout(job.timer);job.remaining=Math.max(0,job.remaining-(performance.now()-job.started));job.timer=undefined;}}if(visible)resized();document.documentElement.style.setProperty('--scene-play',visible?'running':'paused');if(visible&&frames.size&&scheduled===undefined)scheduled=raf(tick);else if(!visible&&scheduled!==undefined){cancel(scheduled);scheduled=undefined;}return;}
      if(visible&&allowed.includes(type))for(const callback of handlers.get(type)||[])try{callback(value)}catch(_){}
    });
    // Frames are mouse-transparent; events contain local coordinates, never page data.
    window.open=()=>null;
  `;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="${csp}"><style nonce="${nonce}">html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}canvas{width:100%;height:100%;display:block;animation:var(--scene-animation,none) ${scene.animation?.durationMs || 1800}ms ease-in-out ${scene.animation?.repeat === false ? 1 : 'infinite'};animation-play-state:var(--scene-play,paused)}html{--scene-animation:${scene.animation ? 'scene-' + scene.animation.preset : 'none'}}@keyframes scene-hop{50%{transform:translateY(-16px)}}@keyframes scene-float{50%{transform:translateY(6px)}}@keyframes scene-wander{50%{transform:translateX(-16px)}}${fragment ? `canvas[hidden]{display:none}html{font:13px system-ui;color-scheme:light dark}*{box-sizing:border-box}${hookPanelControlStyles}${fragment.css}` : ''}</style></head><body><canvas id="${nonce}-canvas" ${fragment ? 'hidden' : ''}></canvas>${fragment ? `<main id="${nonce}-content" style="height:100%;overflow:auto">${fragment.html}</main>` : ''}<script nonce="${nonce}">${escapeScript(three)}\n(()=>{${bootstrap}})();\n${escapeScript(fragment?.script || scene.script || '')}</script></body></html>`;
  return { html, csp };
}
