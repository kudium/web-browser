// A self-contained document in an in-memory session. No browser UI bridge,
// page content, network requests or third-party scripts on the lock screen.
export const browserLockDocument = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<title>Kudium is locked</title>
<style>
:root {
  color-scheme: light dark;
  --ink:#202224; --muted:#43474a; --material:#d1d4d6; --light:#ffffffdf; --shade:#1a20252b;
  --glass:#ffffff54; --edge:#ffffffa6; --rim:#ffffffed; --line:#00000019;
  --field:#ffffff75; --inverse:#fff; --error:#86282d;
}
@media(prefers-color-scheme:dark) {
  :root {
    --ink:#f6f7f8; --muted:#dddedf; --material:#2a2c2f; --light:#ffffff39; --shade:#00000092;
    --glass:#ffffff0c; --edge:#ffffff30; --rim:#ffffff85; --line:#0000002f;
    --field:#11121452; --inverse:#222426; --error:#ffbfc3;
  }
}
* { box-sizing:border-box }
body { margin:0; font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; color:var(--ink) }
main {
  min-height:100vh; position:relative; isolation:isolate; display:flex; overflow:hidden; padding:40px 18px;
  background:
    radial-gradient(ellipse at 12% 3%,var(--light),transparent 64%),
    radial-gradient(ellipse at 84% 94%,var(--shade),transparent 74%),var(--material);
  transition:opacity .16s;
}
main::before { content:""; position:absolute; inset:0 0 auto; height:32px; -webkit-app-region:drag }
/* Diffuse, neutral light behind the glass, independent of the private workspace. */
.frost { position:absolute; inset:-32px; z-index:-1; filter:blur(clamp(10px,1.8vw,28px)); pointer-events:none }
.frost::before,.frost::after {
  content:""; position:absolute; width:150%; height:150%; border-radius:50%;
  border:2px solid var(--rim); box-shadow:inset 0 16px 52px var(--light),0 -22px 85px var(--shade);
}
.frost::before { top:43%; left:-18%; transform:rotate(-24deg); background:linear-gradient(130deg,var(--glass),transparent 42%) }
.frost::after { bottom:63%; right:-65%; transform:rotate(-32deg); opacity:.56 }
form { width:min(268px,100%); margin:auto; text-align:center; position:relative; transition:transform .16s }
.revealing main { opacity:0 }
.revealing form { transform:translateY(-4px) scale(.98) }
svg { fill:none; stroke:currentColor; stroke-linecap:round; stroke-linejoin:round; stroke-width:1.7 }
.seal,.entry {
  backdrop-filter:blur(40px) saturate(.9);
  border:1px solid var(--edge);
  box-shadow:inset 0 1px 0 var(--rim),inset 0 -1px 1px #ffffff1f,0 0 0 1px var(--line),0 8px 24px #0000000d;
}
.seal {
  display:grid; place-items:center; margin:auto; width:78px; height:78px; border-radius:50%;
  background:linear-gradient(145deg,#ffffff45,transparent 48%,#ffffff24),var(--glass);
  box-shadow:inset 0 1px 1px var(--rim),inset 0 -2px 5px #ffffff33,inset 0 0 18px #ffffff20,
    0 0 0 1px var(--line),0 9px 24px #00000012;
}
.seal svg { filter:drop-shadow(0 1px 1px #00000016) }
h1 { margin:13px 0 24px; font-size:24px; font-weight:600; line-height:1.2; letter-spacing:-.65px }
.entry { position:relative; border-radius:30px; background:var(--field) }
button,input { font:inherit; border:none; color:inherit; border-radius:30px; background:transparent }
input { display:block; width:100%; padding:0 52px 0 18px; height:44px; font-size:15px }
input::placeholder { color:var(--muted) }
button { cursor:pointer; font-weight:500; transition:background .14s,transform .14s }
#unlock {
  display:grid; place-items:center; position:absolute; top:6px; right:6px; width:32px; height:32px; padding:0;
  background:var(--ink); color:var(--inverse);
}
#unlock:enabled:hover { transform:scale(1.07) }
#unlock:enabled:active { transform:scale(.95) }
#unlock[aria-busy] svg { display:none }
#unlock[aria-busy]::after {
  content:""; width:14px; height:14px; border-radius:50%; border:2px solid currentColor;
  border-right-color:transparent; animation:spin .7s linear infinite;
}
@keyframes spin { to { transform:rotate(360deg) } }
#touch { margin-top:14px; min-height:36px; padding:0 14px; font-size:13px }
#touch svg { vertical-align:middle; margin:-2px 7px 0 0 }
#touch:enabled:hover { background:var(--glass) }
:disabled { opacity:.7; cursor:wait }
:focus-visible { outline:2px solid color-mix(in srgb,var(--ink) 52%,transparent); outline-offset:3px }
#feedback { position:absolute; top:100%; width:100%; padding-top:7px; color:var(--error); font-size:13px }
#hint { position:absolute; bottom:18px; left:0; right:0; text-align:center; color:var(--muted); font-size:12px }
@media(max-height:400px) {
  main { padding:28px 18px 68px }
  h1 { font-size:21px; margin:9px 0 16px }
  .seal { width:58px; height:58px }
  #hint { bottom:7px }
}
@media(prefers-reduced-transparency:reduce),(prefers-contrast:more) {
  .frost { display:none }
  main,.entry,.seal { background:var(--material); backdrop-filter:none; box-shadow:none }
  .entry { border-color:var(--muted) }
}
@media(prefers-reduced-motion:reduce) { * { transition:none!important } }
</style></head>
<body><main><div class="frost" aria-hidden="true"></div>
<form autocomplete="off" aria-label="Unlock Kudium">
<div class="seal"><svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true">
<rect x="4.5" y="10" width="15" height="11.5" rx="3"/><path d="M7.5 10V7a4.5 4.5 0 0 1 9 0v3M12 15v2"/></svg></div>
<h1>Kudium</h1>
<div class="entry">
<input type="password" autocomplete="off" required maxlength="128" placeholder="Passcode" aria-label="Passcode" aria-describedby="feedback" disabled>
<button id="unlock" aria-label="Unlock" type="submit" disabled><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></button>
</div>
<button type="button" id="touch" hidden><svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
<path d="M5 4a11 11 0 0 1 14 0M2 12a10 8 0 0 1 20 0M5 18c1-2 1-4 1-6a6 5 0 0 1 12 0c0 2 1 4 3 5M8 21c2-3 2-6 2-9a2 2 0 0 1 4 0c0 4 1 7 4 9M12 18l1 4"/></svg><span>Use Touch ID</span></button>
<div id="feedback" role="alert"></div>
</form><div id="hint"></div></main></body></html>`;
