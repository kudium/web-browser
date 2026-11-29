/** The character lives entirely in hook source; the host only supplies generic scene APIs. */
export const snackerCatScript = String.raw`
const W=240,H=180;
const renderer=new THREE.WebGLRenderer({canvas:scene.canvas,alpha:true,antialias:true});
renderer.setPixelRatio(1);renderer.setSize(W,H,false);
const paint=document.createElement('canvas');paint.width=W;paint.height=H;
const ctx=paint.getContext('2d'),texture=new THREE.CanvasTexture(paint);
texture.generateMipmaps=false;texture.minFilter=texture.magFilter=THREE.LinearFilter;
const world=new THREE.Scene(),camera=new THREE.OrthographicCamera(0,W,H,0,0.1,10);
camera.position.z=2;
const picture=new THREE.Mesh(new THREE.PlaneGeometry(W,H),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}));
picture.position.set(W/2,H/2,0);world.add(picture);
const fur='#e6a45d',ink='#66442f',cream='#ffe9c2';
let x=174,fromX=x,toX=x,growth=0,fromGrowth=0,targetGrowth=0,attention=true,progress=0;
let mode='idle',previous='blink',start=0,duration=1,framePending=false,idleCancel,look=0;
let particles=[],floorCrumbs=[],cookieSeed=0,hadSnack=false;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ease=t=>t*t*(3-2*t);
function oval(px,py,rx,ry,color,outline=true){
 ctx.beginPath();ctx.ellipse(px,py,rx,ry,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
 if(outline){ctx.strokeStyle=ink;ctx.lineWidth=1.8;ctx.stroke();}
}
function line(points,color=ink,width=1.8){ctx.beginPath();ctx.moveTo(points[0],points[1]);for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();}
function cookie(px,py,r,bites=0,angle=0){
 ctx.save();ctx.translate(px,py);ctx.rotate(angle);ctx.beginPath();
 if(!bites)ctx.arc(0,0,r,0,Math.PI*2);
 else{
  ctx.arc(0,0,r,0.8,4.8);
  ctx.quadraticCurveTo(r*.3,-r*.6,r*.1,-r*.4);
  ctx.quadraticCurveTo(r*.55,-r*.4,r*.38,-r*.07);
  ctx.quadraticCurveTo(r*.7,r*.03,r*.45,r*.35);
  ctx.quadraticCurveTo(r*.75,r*.45,Math.cos(.8)*r,Math.sin(.8)*r);ctx.closePath();
 }
 ctx.fillStyle='#d9a354';ctx.fill();ctx.strokeStyle='#986c36';ctx.lineWidth=1.4;ctx.stroke();ctx.clip();
 for(const [cx,cy] of [[-0.4,-0.35],[0.3,-0.48],[0.45,0.2],[-0.3,0.4],[0,0]])oval(cx*r,cy*r,1.5,1.1,'#69462d',false);
 ctx.restore();
}
function cat(t){
 const walk=mode==='walk'||mode==='chase',gait=walk?Math.sin(t*Math.PI*8):0;
 const stretch=mode==='stretch'?Math.sin(t*Math.PI):0;
 const bow=mode==='sorry'?Math.sin(t*Math.PI)*9:0;
 const breathe=mode==='nap'?Math.sin(t*Math.PI*4)*1.8:0;
 const y=149+(walk?Math.abs(gait)*-2:0)+bow+breathe;
 ctx.save();ctx.translate(x,y);
 // A swishing, striped tail, pointed ears, whiskers and four paws: unmistakably a cat.
 ctx.beginPath();ctx.moveTo(19,0);ctx.bezierCurveTo(44,7,47,-30,32+Math.sin(t*7)*5,-30);
 ctx.strokeStyle=ink;ctx.lineWidth=12;ctx.lineCap='round';ctx.stroke();ctx.strokeStyle=fur;ctx.lineWidth=8;ctx.stroke();
 ctx.globalAlpha=.18;oval(0,17,30+growth*10,5,ink,false);ctx.globalAlpha=1;
 oval(0,-7,22+growth*13+stretch*6,26-stretch*6,fur);
 oval(0,-3,14+growth*7,20-stretch*5,cream,false);
 for(const [px,shift] of [[-17,gait],[17,-gait],[-8,-gait],[8,gait]]){
  oval(px,14+shift*3,7,5,cream);line([px-2,14+shift*3,px-2,17+shift*3],ink,0.7);
 }
 ctx.save();ctx.translate(stretch*8,-44+bow*0.4);
 ctx.rotate(mode==='innocent'?Math.sin(t*Math.PI)*-.16:mode==='peek'?Math.sin(t*Math.PI)*.13:0);
 const earTilt=mode==='sorry'?5:0;
 for(const sign of [-1,1]){
  ctx.beginPath();ctx.moveTo(sign*24,-8);ctx.lineTo(sign*(25+earTilt),-29+earTilt);ctx.lineTo(sign*7,-17);ctx.closePath();ctx.fillStyle=fur;ctx.fill();ctx.strokeStyle=ink;ctx.lineWidth=1.8;ctx.stroke();
  ctx.beginPath();ctx.moveTo(sign*21,-10);ctx.lineTo(sign*22,-23+earTilt);ctx.lineTo(sign*12,-16);ctx.closePath();ctx.fillStyle='#eeaaa0';ctx.fill();
 }
 oval(0,-2,27,22,fur);
 for(const offset of [-8,0,8])line([offset-2,-22,offset,-16,offset+2,-20],'#b7783d',2.4);
 const blink=mode==='nap'||(mode==='blink'&&t>.25&&t<.75);
 const squint=mode==='eat'&&t>.45,innocent=mode==='innocent';
 for(const sign of [-1,1]){
  const px=sign*11;
  if(blink||squint)line([px-5,-4,px,-1,px+5,-4],ink,2);
  else{
   oval(px,-5,6,innocent?7:5.8,'#fff4dd');oval(px+look*(innocent?2.8:1.8),-4,3.4,4.3,'#7fa881',false);
   oval(px+look*(innocent?2.8:1.8),-4,1.6,3.6,'#263b32',false);oval(px+look*1.8-1,-6,1.1,1.1,'#ffffff',false);
  }
 }
 oval(-7,8,10,7,cream,false);oval(7,8,10,7,cream,false);
 ctx.beginPath();ctx.moveTo(-3,4);ctx.lineTo(3,4);ctx.lineTo(0,7);ctx.closePath();ctx.fillStyle='#c87e79';ctx.fill();
 const chew=mode==='eat'?Math.abs(Math.sin(t*22))*2.8:0;
 line([0,7,0,10+chew,-4,12+chew],ink,1.3);line([0,10+chew,4,12+chew],ink,1.3);
 for(const sign of [-1,1]){line([sign*15,6,sign*33,2],ink,1);line([sign*16,10,sign*34,12],ink,1);}
 if(hadSnack&&mode!=='idle'){oval(17,10,1.7,1.2,'#986c36',false);oval(-15,11,1.4,1.1,'#c4944b',false);}
 if(mode==='scratch'){const pawY=-15-Math.sin(t*27)*4;oval(25,pawY,6,8,cream);}
 if(mode==='innocent'){look=1;oval(-20,12,6,7,cream);line([-3,-27,2,-25,7,-27],'#b7783d',1.5);}
 ctx.restore();
 // A small collar and bell add personality without a remote texture or model.
 ctx.beginPath();ctx.moveTo(-15,-25);ctx.quadraticCurveTo(0,-19,15,-25);ctx.strokeStyle='#568f8b';ctx.lineWidth=4;ctx.stroke();
 oval(0,-19,3.6,4.4,'#eec76a');line([0,-18,0,-16],ink,0.7);
 if(mode==='sorry')oval(-15,-22,6,8,cream);
 ctx.restore();

}
function makeCrumbs(){
 particles=Array.from({length:18},(_,i)=>({vx:(Math.random()-.5)*50,vy:-15-Math.random()*35,delay:i*.025,r:1+Math.random()*1.8,dark:i%3===0}));
 floorCrumbs.push(...Array.from({length:3},()=>({x:clamp(x+(Math.random()-.5)*44,9,W-9),y:167+Math.random()*4,r:1+Math.random()*1.6})));
 floorCrumbs=floorCrumbs.slice(-16);
}
function draw(time){
 framePending=false;const t=clamp((time-start)/duration,0,1);
 x=fromX+(toX-fromX)*ease(t);growth=fromGrowth+(targetGrowth-fromGrowth)*ease(t);
 ctx.clearRect(0,0,W,H);
 for(const crumb of floorCrumbs)oval(crumb.x,crumb.y,crumb.r,crumb.r*.6,'#b68a4a',false);
 cat(t);
 if(mode==='eat'){
  const p=clamp(t/.65,0,1),cx=x-40*(1-p),cy=86+22*p;
  if(p<1)cookie(cx,cy,12*(1-p*.72),p>.4?1:0,t*1.6);
  for(const crumb of particles){const age=Math.max(0,t-.28-crumb.delay);if(!age)continue;ctx.globalAlpha=1-clamp(age*1.25,0,1);oval(x+crumb.vx*age,110+crumb.vy*age+150*age*age,crumb.r,crumb.r*.65,crumb.dark?'#69462d':'#d8ad6a',false);ctx.globalAlpha=1;}
 }
 if(mode==='sorry'&&t>.25)cookie(x-23,127,7,1,-.5);

 if(mode==='chase')cookie(clamp(toX+(1-t)*25,12,W-12),163,4,1,t*4);
 texture.needsUpdate=true;renderer.render(world,camera);
 if(t<1){framePending=true;requestAnimationFrame(draw);}
 else{if(mode==='innocent'||mode==='sorry'){hadSnack=false;floorCrumbs=[];}queueIdle();}
}
function play(next,ms=1700){
 idleCancel?.();idleCancel=undefined;mode=next;start=performance.now();duration=ms;fromX=x;fromGrowth=growth;
 toX=next==='walk'||next==='chase'?45+Math.random()*(W-90):x;
 if(next==='eat'){hadSnack=true;makeCrumbs();}
 if(next==='innocent'||next==='sorry')toX=W-54;
 if(!framePending){framePending=true;requestAnimationFrame(draw);}
}
function queueIdle(){
 idleCancel?.();
 idleCancel=scene.after(3500+Math.random()*5000,()=>{
  const choices=['walk','walk','scratch','stretch','blink','nap','peek','chase'].filter(value=>value!==previous);
  const next=choices[Math.floor(Math.random()*choices.length)];previous=next;
  if(next==='peek')look=Math.random()<.5?-1:1;
  play(next,next==='blink'?500:next==='nap'?2400:2000);
 });
}
scene.on('overlay-changed',value=>{
 const wasSnack=hadSnack||progress>0,changedAttention=attention!==value.attention;
 attention=value.attention;progress=value.progress;targetGrowth=progress;
 if(!attention){look=-1;play('eat',1700);}
 else if(wasSnack){look=Math.random()<.5?-1:1;play(Math.random()<.5?'innocent':'sorry',2200);}
 else if(changedAttention)queueIdle();
});
scene.on('pointer',value=>{look=clamp((value.x/Math.max(1,scene.canvas.clientWidth)*W-x)/55,-1,1);});
// Finite animation bursts; the shared timer sleeps and pauses with scene visibility.
start=performance.now()-1;draw(performance.now());
`;
