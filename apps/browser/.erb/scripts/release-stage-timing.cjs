const fs = require('node:fs');
const started = new Map();

function record(event) {
  const file = process.env.KUDIUM_RELEASE_TIMING_FILE;
  if (!file) return;
  fs.appendFileSync(file, JSON.stringify({ ...event, arch: process.env.KUDIUM_RELEASE_ARCH,
    pid: process.pid }) + '\n', { mode: 0o600 });
}
function begin(phase) {
  if (!process.env.KUDIUM_RELEASE_TIMING_FILE) return;
  const time = Date.now();
  started.set(phase, time);
  record({ event: 'start', phase, startedAt: new Date(time).toISOString() });
}
function end(phase, status = 'ok') {
  const time = started.get(phase);
  if (time === undefined) return;
  started.delete(phase);
  const durationMs = Date.now() - time;
  record({ event: 'finish', phase, startedAt: new Date(time).toISOString(), durationMs, status });
  console.log(`Release phase ${phase}: ${(durationMs / 1000).toFixed(1)}s (${status})`);
}
async function timed(phase, operation) {
  begin(phase);
  try { const value = await operation(); end(phase); return value; }
  catch (error) { end(phase, 'failed'); throw error; }
}
module.exports = { begin, end, timed };
