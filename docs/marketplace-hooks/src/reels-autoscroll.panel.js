const get = (id) => document.getElementById(id);
const fields = ["replay", "delay", "minutes"];
let state,
  busy = false,
  tick;
function status() {
  clearTimeout(tick);
  let message = state.message;
  if (state.enabled && state.until) {
    const left = Math.max(0, Math.ceil((state.until - Date.now()) / 1000));
    message +=
      " · " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
    if (left && !document.hidden) tick = setTimeout(status, 1000);
  }
  get("status").textContent = message;
}
function render() {
  get("toggle").setAttribute("aria-checked", String(state.enabled));
  get("toggle").disabled = busy;
  for (const key of fields) {
    get(key).value = state[key];
    get(key).disabled = busy || (key === "delay" && state.replay === -1);
  }
  get("reset").disabled = busy || !state.count;
  get("count").textContent =
    state.count + (state.count === 1 ? " reel watched" : " reels watched");
  status();
}
async function change(key, value) {
  if (busy || !state) return;
  busy = true;
  get("error").textContent = "";
  const active = document.activeElement;
  render();
  try {
    state = await kudiumHookPanel.invoke("configure", { key, value });
  } catch {
    get("error").textContent =
      "Couldn’t update. Reopen the Reels panel and try again.";
  } finally {
    busy = false;
    render();
    if (document.activeElement === document.body)
      active?.focus({ preventScroll: true });
  }
}
for (const key of fields) get(key).disabled = true;
get("toggle").onclick = () => change("enabled", !state.enabled);
get("reset").onclick = () => change("reset", true);
for (const key of fields)
  get(key).onchange = () => change(key, Number(get(key).value));
document.addEventListener("visibilitychange", () => {
  if (state) status();
});
kudiumHookPanel.onUpdate((output) => {
  state = output.content.data;
  render();
});
