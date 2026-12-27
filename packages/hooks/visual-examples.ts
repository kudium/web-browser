import { spaceWidgetsExample } from "./space-widgets";
import { snackerCatScript } from "./snacker-cat";
import type { HookExample } from "./panel-examples";
/** Shared source: the editor and public tutorial use the same runnable examples. */
export const hookVisualExamples: HookExample[] = [
  spaceWidgetsExample,
  {
    id: "ambient-mode",
    name: "Ambient light and dark controls",
    stage: "after",
    source: `// Enable 3D ambient in this space. Adapt native page controls to the scene.
// Separate thresholds prevent flicker when brightness hovers near the middle.
const root = document.documentElement;
const original = root.style.colorScheme;
let mode = original;
function adapt(sample) {
  const next = !sample ? original : sample.brightness < 0.35 ? 'dark'
    : sample.brightness > 0.65 ? 'light' : mode;
  if (next !== mode) {
    mode = next;
    root.style.colorScheme = next;
  }
}
adapt(context.ambient.current);
context.ambient.onChange(adapt);
context.onCleanup(() => { root.style.colorScheme = original; });`,
  },
  {
    id: "appearance-forest",
    name: "Appearance: forest frame and panels",
    stage: "after",
    source: `await context.appearance.set({target:'frame',background:{color:'#243b38'}});
await context.appearance.set({target:'panels',background:{gradient:{angle:135,colors:['#243b38','#182725']}},borderColor:'#45645f',borderRadius:12});
// Browser options → Reset hook appearance and decorations restores defaults.
// Disabling or unloading this hook removes its overrides automatically.`,
  },
  {
    id: "appearance-image",
    name: "Appearance: image-backed panels",
    stage: "after",
    source: `await context.appearance.set({
  target:'panels',background:{color:'#182725',image:{asset:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAZUlEQVR4nGNgoCZ4uyz0PyXyYAW4FOGTQ1Gkq631H6YYhpHFCNpODMZrwP//HzA0oIvhNQDkXGQno/MJGgDDz3PrSPMCseGAJw4IG0JQM7EGEB0O2AwgKSApCkR8YgQNIFacKgAAXqJBmf0VVH4AAAAASUVORK5CYII=',fit:'contain',opacity:0.12}},
});`,
  },
  {
    id: "decoration-cat",
    name: "Decoration: hopping pixel cat",
    stage: "after",
    source: `await context.decorations.add({
  id:'playful-cat',target:'space',asset:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAZUlEQVR4nGNgoCZ4uyz0PyXyYAW4FOGTQ1Gkq631H6YYhpHFCNpODMZrwP//HzA0oIvhNQDkXGQno/MJGgDDz3PrSPMCseGAJw4IG0JQM7EGEB0O2AwgKSApCkR8YgQNIFacKgAAXqJBmf0VVH4AAAAASUVORK5CYII=',
  size:{width:64,height:64},position:{anchor:'bottom-right',offsetX:16,offsetY:16},
  animation:{preset:'hop',durationMs:1800,repeat:true},
});`,
  },
  {
    id: "decoration-glutton",
    name: "Decoration: mischievous cookie cat",
    stage: "after",
    source: `// Install on one page. Everything the cat does lives in this scene source.
// The generic overlay leaves real tab content untouched.
await context.decorations.add({
  id:'space-snacker',target:'space',renderer:'webgl',layer:'foreground',
  overlay:{idleMs:4000,stepMs:2800},
  size:{width:240,height:180},position:{anchor:'bottom-right',offsetX:0,offsetY:0},
  events:['overlay-changed','pointer'],
  script:\`${snackerCatScript}\`,
});
// Remove or disable this hook to restore the ordinary sidebar.`,
  },
  {
    id: "decoration-space",
    name: "Sidebar space: quiet garden canvas",
    stage: "after",
    source: `// Paint over favorites, search and tabs without replacing real content.
// Use surface.type:'space-content' to cover only the tab-list viewport.
// Leave the sidebar for 4 seconds to see the garden; hover restores tabs.
await context.decorations.add({
  id:'space-garden',target:'space',layer:'foreground',renderer:'canvas',
  surface:{type:'space',restoreOnHover:true,idleMs:4000},
  size:{width:320,height:768},events:['pointer','theme-changed','resize'],
  script:\`const canvas=scene.canvas,ctx=canvas.getContext('2d');
let tint='#345a51',phase=0;
function paint(){
 const {width:W,height:H}=scene.viewport;if(!W||!H)return;
 // Draw in viewport pixels while retaining the bounded backing resolution.
 ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
 const sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,'#182c35');sky.addColorStop(1,tint);
 ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
 ctx.fillStyle='#f3dfb0';ctx.beginPath();ctx.arc(W*.76,H*.15,22,0,Math.PI*2);ctx.fill();
 for(let i=0;i<18;i++){
  const x=15+(i*79)%W,y=H*.35+(i*67)%(H*.55);
  ctx.strokeStyle='#7ea58b';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,H);ctx.quadraticCurveTo(x-20,y+50,x+Math.sin(phase+i)*5,y);ctx.stroke();
  ctx.fillStyle=i%2?'#edbca1':'#d7c67f';ctx.beginPath();ctx.ellipse(x+Math.sin(phase+i)*5,y,5,9,.3,0,Math.PI*2);ctx.fill();
 }
}
// Rendering stops between small changes, and timers pause with visibility.
function sway(){phase+=.2;paint();scene.after(1500,sway);}sway();
scene.on('theme-changed',theme=>{tint=theme.frame;paint();});
scene.on('resize',paint);
// Optional cooperative restoration. Hover restoration also works without this.
scene.on('pointer',p=>{if(p.y<40)scene.restore();});\`,
});
// Browser options → Reset hook appearance and decorations always restores tabs.`,
  },
  {
    id: "decoration-canvas",
    name: "Decoration: reactive canvas cat",
    stage: "after",
    source: `await context.decorations.add({
  id:'curious-cat',target:'space',renderer:'canvas',size:{width:96,height:96},events:['pointer','theme-changed'],
  script: \`const ctx=scene.canvas.getContext('2d');let x=48,tint='#edaa57';
scene.on('pointer',p=>{x=p.x;});scene.on('theme-changed',theme=>{tint=theme.primary;});
function draw(time){
  ctx.clearRect(0,0,96,96);ctx.save();ctx.translate(0,Math.sin(time/500)*5);
  ctx.fillStyle=tint;ctx.beginPath();ctx.ellipse(48,57,27,24,0,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.moveTo(23,44);ctx.lineTo(26,19);ctx.lineTo(43,35);ctx.moveTo(55,35);ctx.lineTo(72,19);ctx.lineTo(75,44);ctx.fill();
  ctx.fillStyle='#ffffff';ctx.fillRect(31,47,10,12);ctx.fillRect(55,47,10,12);
  ctx.fillStyle='#182725';const look=(x-48)/24;ctx.fillRect(34+look,51,4,7);ctx.fillRect(58+look,51,4,7);
  ctx.fillStyle='#df637e';ctx.beginPath();ctx.moveTo(44,63);ctx.lineTo(52,63);ctx.lineTo(48,68);ctx.fill();ctx.restore();
  requestAnimationFrame(draw);
}requestAnimationFrame(draw);\`,
});`,
  },
  {
    id: "decoration-three",
    name: "Decoration: Three.js reactive cat",
    stage: "after",
    source: `await context.decorations.add({
  id:'three-cat',target:'space',renderer:'webgl',size:{width:160,height:160},events:['pointer','theme-changed'],
  script: \`// THREE is bundled locally; imports, fetch and CDN scripts are unavailable.
const renderer=new THREE.WebGLRenderer({canvas:scene.canvas,alpha:true,antialias:false});
renderer.setPixelRatio(1);renderer.setSize(160,160,false);
const world=new THREE.Scene(),camera=new THREE.PerspectiveCamera(40,1,0.1,20);camera.position.z=4;
const cat=new THREE.Group();world.add(cat);
const fur=new THREE.MeshBasicMaterial({color:'#eda655'}),eye=new THREE.MeshBasicMaterial({color:'#182725'});
const head=new THREE.Mesh(new THREE.SphereGeometry(0.7,16,12),fur);cat.add(head);
for(const side of [-1,1]){
  const ear=new THREE.Mesh(new THREE.ConeGeometry(0.23,0.5,3),fur);ear.position.set(side*0.44,0.65,0);cat.add(ear);
  const pupil=new THREE.Mesh(new THREE.SphereGeometry(0.08,8,6),eye);pupil.position.set(side*0.25,0.08,0.66);cat.add(pupil);
}
let look=0;scene.on('pointer',p=>{look=(p.x/160-0.5)*0.8;});scene.on('theme-changed',theme=>fur.color.set(theme.primary));
function draw(time){cat.rotation.y=look;cat.position.y=Math.sin(time/450)*0.12;renderer.render(world,camera);requestAnimationFrame(draw);}
requestAnimationFrame(draw);\`,
});`,
  },
];
