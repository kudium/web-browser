// Keep the session only across Instagram's same-document Reel changes.
const slot = Symbol.for("kudium.reels-autoscroll");
const carried = Reflect.get(document,slot);
Reflect.deleteProperty(document,slot);
const prefs = carried?.href === location.href && Date.now()-carried.at<5000
  ? carried.prefs
  : {enabled:false,replay:0,delay:0,minutes:0,until:0,count:0};
/** @type {HTMLVideoElement | undefined} */
let current;
let passes=0, previous=0, pending=0, expiry=0, replayTimer=0, message="", lastSent="";
const blocked = () => document.hidden || !!document.querySelector(
  '[role="dialog"],[aria-modal="true"],textarea:focus,[contenteditable="true"]:focus');
function snapshot(){
  return {...prefs,message:!prefs.enabled ? message || "Off" :
    blocked() ? "Paused" : pending ? "Waiting" : message || "On"};
}
function publish(){
  if(context.signal.aborted)return;
  const data=snapshot(), key=JSON.stringify(data);
  if(key===lastSent)return;
  lastSent=key;
  return context.panel.update({id:"reels",title:"Reels AutoScroll",
    content:{type:"html",...panelDesign,data},
    actions:[{id:"configure",label:"Playback settings"}]});
}
function cancel(){
  clearTimeout(replayTimer);
  clearTimeout(pending);
  pending=0;
}
function resetVideo(){
  cancel();
  current=undefined;
  passes=previous=0;
  message="";
}
function expired(){
  if(!prefs.enabled || !prefs.until || Date.now()<prefs.until)return false;
  resetVideo();
  prefs.enabled=false;
  prefs.until=0;
  message="Timer ended";
  publish();
  return true;
}
function arm(){
  clearTimeout(expiry);
  if(prefs.until && !expired())expiry=window.setTimeout(arm,Math.max(1,prefs.until-Date.now()));
}
context.panel.onAction("configure",async input=>{
  if(!input || typeof input!=="object")throw Error("Missing setting");
  const key=String(Reflect.get(input,"key")),value=Reflect.get(input,"value");
  if(key==="enabled" && typeof value==="boolean"){
    resetVideo();
    prefs.enabled=value;
  }else if(key==="reset" && value===true)prefs.count=0;
  else if((key==="replay"||key==="delay"||key==="minutes") && ({replay:[0,1,2,-1],delay:[0,1,3,5],minutes:[0,15,30,60]})[key].includes(value)){
    prefs[key]=value;
    if(key!=="minutes")resetVideo();
  }else throw Error("Invalid playback setting");
  if(key==="minutes"||key==="enabled"){
    prefs.until=prefs.enabled && prefs.minutes ? Date.now()+prefs.minutes*60000 : 0;
    arm();
  }
  await publish();
  return snapshot();
});
// Only accept the centered video in Instagram's vertical snap feed.
/** @param {HTMLVideoElement} video */
function feed(video){
  if(!video?.isConnected || video.tagName!=="VIDEO")return;
  const rect=video.getBoundingClientRect();
  if(rect.height<100 || rect.width<80 || rect.right<=0 || rect.left>=innerWidth)return;
  for(let box=video.parentElement;box;box=box.parentElement){
    if(box.clientHeight<100 || box.scrollHeight<=box.clientHeight+10)continue;
    if(!getComputedStyle(box).scrollSnapType.startsWith("y"))continue;
    const bounds=box.getBoundingClientRect(), mid=bounds.top+box.clientHeight/2;
    if(Math.abs(rect.top+rect.height/2-mid)<box.clientHeight*.2 && mid>0 && mid<innerHeight)return box;
    return;
  }
}
/** @param {HTMLVideoElement} video */
function advance(video){
  pending=0;
  if(!prefs.enabled||expired()||video!==current||blocked()||context.signal.aborted)return publish();
  const box=feed(video);
  if(!box || (video.paused && !video.ended))return publish();
  const before=box.scrollTop;
  if(before+box.clientHeight>=box.scrollHeight-2){
    message="No next Reel";
    return publish();
  }
  resetVideo();
  // Advance only the feed, leaving the page and any outer scrollers untouched.
  box.scrollBy({top:box.clientHeight,behavior:"instant"});
  if(box.scrollTop<=before+1)message="Scroll to continue";
  publish();
}
/** @param {HTMLVideoElement} video */
function complete(video){
  if(pending || expired() || blocked() || !feed(video))return;
  previous=0;
  if(++passes===1)prefs.count++;
  if(prefs.replay===-1 || passes<=prefs.replay){
    message=prefs.replay===-1 ? "Looping" : "Replay "+passes+" of "+prefs.replay;
    // Instagram normally restarts playback itself.
    replayTimer=window.setTimeout(()=>{
      if(prefs.enabled && current===video && video.ended && !blocked() && feed(video) && !expired())
        video.play().catch(()=>{if(current===video){message="Press play";publish()}});
    },120);
  }else{
    pending=window.setTimeout(()=>advance(video),prefs.delay*1000);
  }
  publish();
}
/** @param {Event} event */
function observe(event){
  const v=event.target;
  if(!prefs.enabled || document.hidden || !(v instanceof HTMLVideoElement) || expired())return;
  if(v!==current){
    if((v.paused && event.type!=="ended") || !feed(v))return;
    resetVideo();
    current=v;
    publish();
  }
  if(event.type==="ended")return complete(v);
  if(event.type==="playing"){
    if(message==="Press play")message="";
    publish();
  }
  if(v.paused || v.seeking || pending)return;
  // Some players wrap the timeline instead of emitting ended.
  const wrapped=previous>0 && previous>=v.duration-.45 && v.currentTime<.4 && v.currentTime<previous;
  previous=v.currentTime;
  if(wrapped)complete(v);
}
function interrupt(){
  if(!prefs.enabled)return;
  cancel();
  previous=0;
  if(!expired())publish();
}
for(const type of ["playing","timeupdate","ended"])context.listen(document,type,observe,true);
context.listen(document,"pause",e=>{
  if(current && current===e.target && !current.ended)interrupt();
},true);
for(const type of ["wheel","touchstart","pointerdown","keydown","visibilitychange","focusin","focusout"])
  context.listen(document,type,interrupt,{capture:true,passive:true});
context.onCleanup(()=>{
  cancel();
  clearTimeout(expiry);
  if(context.url!==location.href && location.pathname.startsWith("/reels/"))
    Reflect.set(document,slot,{href:location.href,at:Date.now(),prefs});
});
arm();
await publish();
