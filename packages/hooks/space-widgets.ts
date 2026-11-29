import type { HookExample } from "./panel-examples";
const script = String.raw`
const root=scene.root,zone=root.querySelector('#zone');
let year=new Date().getFullYear(),month=new Date().getMonth(),selectedDay=new Date().getDate();
function clocks(){
 const now=new Date(),timeZone=zone.value==='local'?undefined:zone.value;
 root.querySelector('#clock').textContent=new Intl.DateTimeFormat(undefined,{timeZone,hour:'2-digit',minute:'2-digit',hour12:false}).format(now);
 root.querySelector('#clock-date').textContent=new Intl.DateTimeFormat(undefined,{timeZone,weekday:'long',month:'long',day:'numeric'}).format(now);
}
function calendar(){
 const first=new Date(year,month,1),days=new Date(year,month+1,0).getDate(),offset=(first.getDay()+6)%7;
 selectedDay=Math.min(selectedDay,days);
 root.querySelector('#month').textContent=new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric'}).format(first);
 const body=root.querySelector('#days');body.replaceChildren();
 for(let row=0;row<6;row++){
  const tr=document.createElement('tr');
  for(let col=0;col<7;col++){
   const day=row*7+col-offset+1,td=document.createElement('td');
   if(day>0&&day<=days){
    const button=document.createElement('button');button.type='button';button.textContent=String(day);button.dataset.day=String(day);button.tabIndex=day===selectedDay?0:-1;
    button.setAttribute('aria-label',new Intl.DateTimeFormat(undefined,{dateStyle:'full'}).format(new Date(year,month,day)));
    button.setAttribute('aria-pressed',String(day===selectedDay));td.append(button);
   }
   tr.append(td);
  }
  body.append(tr);
 }
 root.querySelector('#selected-date').textContent=new Intl.DateTimeFormat(undefined,{dateStyle:'full'}).format(new Date(year,month,selectedDay));
}
zone.addEventListener('change',clocks);
root.addEventListener('click',event=>{
 const button=event.target.closest('button');if(!button)return;
 if(button.dataset.month){const date=new Date(year,month+Number(button.dataset.month),1);year=date.getFullYear();month=date.getMonth();calendar();}
 if(button.dataset.day){selectedDay=Number(button.dataset.day);calendar();root.querySelector('[data-day="'+selectedDay+'"]').focus();}
 if(button.id==='back-to-tabs')scene.restore();
});
root.addEventListener('keydown',event=>{
 const day=event.target.dataset?.day,step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];
 if(!day||!step)return;event.preventDefault();
 const next=Math.max(1,Math.min(new Date(year,month+1,0).getDate(),Number(day)+step));selectedDay=next;calendar();root.querySelector('[data-day="'+next+'"]').focus();
});
// One sleeping timer. It pauses while the widget is hidden; no polling of app data.
function tick(){clocks();scene.after(30000,tick);}tick();calendar();
`;
export const spaceWidgetsExample: HookExample = {
  id: "decoration-space-widgets",
  name: "Sidebar space: calendar and timezone widgets",
  stage: "after",
  source: `// Isolated HTML/CSS with local widget interactions; no app DOM or network.
// Browser-owned Show tabs / Show widgets controls stay outside this document.
await context.decorations.add({
 id:'space-widgets',target:'space',layer:'foreground',renderer:'html',
 surface:{type:'space',interactive:true,restoreOnHover:false,idleMs:4000},
 content:{type:'html',
  html:\`<section class="widgets">
   <header><p class="eyebrow">Your space</p><h1>Today, at a glance</h1></header>
   <section class="card kudium-form"><label class="kudium-field">Timezone<select id="zone">
    <option value="local">Local timezone</option><option value="Europe/London">London</option><option value="America/Toronto">Toronto</option><option value="America/New_York">New York</option><option value="Africa/Lagos">Lagos</option><option value="Asia/Dubai">Dubai</option><option value="Asia/Tokyo">Tokyo</option>
   </select></label><p id="clock" class="clock"></p><p id="clock-date"></p></section>
   <section class="card"><div class="calendar-heading"><button type="button" data-month="-1" aria-label="Previous month">‹</button><h2 id="month"></h2><button type="button" data-month="1" aria-label="Next month">›</button></div>
    <table aria-label="Calendar"><thead><tr><th>Mo</th><th>Tu</th><th>We</th><th>Th</th><th>Fr</th><th>Sa</th><th>Su</th></tr></thead><tbody id="days"></tbody></table>
    <p id="selected-date" role="status"></p>
   </section><button type="button" id="back-to-tabs" class="kudium-button">Back to tabs</button>
  </section>\`,
  css:\`body{background:var(--kudium-frame,#243b38);color:#edf5f0}.widgets{min-height:100%;padding:16px;display:flex;flex-direction:column;gap:14px}h1{font-size:20px;margin:2px 0}h2{font-size:13px;margin:0}.eyebrow{font-size:11px;opacity:.65;margin:0}.card{padding:14px;border-radius:12px;background:#ffffff0c;border:1px solid #ffffff12}.clock{font-size:36px;letter-spacing:-1px;margin:4px 0;font-variant-numeric:tabular-nums}#clock-date,#selected-date{font-size:11px;opacity:.65;margin:0}.calendar-heading{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.calendar-heading button{border:0;background:transparent;color:inherit;font-size:24px;cursor:pointer}table{width:100%;table-layout:fixed;border-collapse:collapse}th{font-size:10px;opacity:.5;font-weight:500;padding:6px 0}td{text-align:center;height:32px}td button{width:100%;min-height:30px;border:0;border-radius:6px;background:transparent;color:inherit;cursor:pointer;font:inherit}td button:hover{background:#ffffff16}td button[aria-pressed=true]{background:var(--kudium-primary,#5aaca8);color:var(--kudium-primary-contrast,#fff)}button:focus-visible{outline:2px solid var(--kudium-primary,#5aaca8);outline-offset:1px}#selected-date{margin-top:12px}\`,
  script:\`${script}\`,
 },
});`,
};
