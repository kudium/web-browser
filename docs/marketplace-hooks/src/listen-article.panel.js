const el = (id) => document.getElementById(id);
const synth = window.speechSynthesis;
const speech = kudiumHookPanel.speech;
let naturalVoices = [],
  audioContext,
  source,
  previewing = false,
  pending = Promise.resolve();
const naturalId = () =>
  naturalVoices.find((v) => v.id === el("voice").value)?.id;
function voiceControls() {
  el("choice").textContent =
    el("voice").selectedOptions[0]?.textContent.split(" · ")[0] ||
    "Choose voice";
  el("preview").hidden = !naturalId();
  el("install").hidden = naturalVoices.length > 0;
  if (el("install").disabled) return;
  el("voice-note").textContent = "";
}
async function loadVoices(install) {
  el("install").disabled = true;
  el("voice-note").textContent = install
    ? "Downloading and verifying voices…"
    : "Checking voices…";
  try {
    const result = await (install ? speech.install() : speech.status());
    naturalVoices = result.installed ? result.voices : [];
    voiceList();
    if (install && naturalVoices.length && !playing)
      el("voice").value = naturalVoices[0].id;
    el("install").disabled = false;
    voiceControls();
  } catch {
    el("voice-note").textContent = install
      ? "Download failed. Check your connection and retry."
      : "Voices are busy. Reopen settings to retry.";
  } finally {
    el("install").disabled = false;
  }
}
if (speech) {
  el("natural").hidden = false;
  document.querySelector(".voice-settings").ontoggle = (event) => {
    if (event.target.open && !naturalVoices.length && !el("install").disabled)
      loadVoices(false);
  };
  el("install").onclick = () => {
    cancel();
    controls();
    loadVoices(true);
  };
  el("preview").onclick = () => {
    if (previewing) {
      cancel();
      controls();
    } else speak(true);
  };
}
let articleData,
  speechChunks = [],
  speechIndex = 0,
  playing = false,
  paused = false,
  generation = 0,
  activeUtterance;
const localVoices = () =>
  synth ? synth.getVoices().filter((voice) => voice.localService) : [];
function voiceList() {
  const saved = el("voice").value,
    voices = localVoices();
  el("voice").replaceChildren(
    ...voices.map((voice) => {
      const option = document.createElement("option");
      option.value = voice.voiceURI;
      option.textContent = voice.name + " · " + voice.lang;
      return option;
    }),
  );
  if (naturalVoices.length) {
    const installed = document.createElement("optgroup");
    installed.label = "System voices";
    installed.append(...el("voice").children);
    if (voices.length) el("voice").append(installed);
    const group = document.createElement("optgroup");
    group.label = "Natural voices";
    for (const item of naturalVoices)
      group.append(new Option(item.name + " · " + item.lang, item.id));
    el("voice").prepend(group);
  }
  const matching =
    voices.find((voice) => voice.voiceURI === saved) ||
    voices.find(
      (voice) =>
        voice.lang.toLowerCase() === (articleData?.lang || "en").toLowerCase(),
    ) ||
    voices.find((voice) => voice.name === "Samantha") ||
    voices[0];
  if (naturalVoices.some((v) => v.id === saved)) el("voice").value = saved;
  else if (matching) el("voice").value = matching.voiceURI;
  voiceControls();
  el("play").disabled =
    (!voices.length && !naturalVoices.length) || !speechChunks.length;
  controls();
  if (!voices.length && !naturalVoices.length && speechChunks.length)
    el("status").textContent =
      "No local voice is available. Install a voice in macOS Accessibility → Spoken Content.";
}
function follow() {
  const list = el("transcript");
  const current = list.querySelector("[aria-current=true]");
  if (!current || current.hidden || !list.clientHeight) return;
  const row = current.getBoundingClientRect(),
    box = list.getBoundingClientRect();
  if (row.top < box.top || row.bottom > box.bottom)
    list.scrollTop +=
      row.top - box.top - Math.max(0, (box.height - row.height) / 2);
}
document.querySelector(".transcript-section").ontoggle = follow;
function passageCount() {
  return speechChunks.length
    ? (speechChunks[speechIndex]?.paragraph || 0) +
        1 +
        " / " +
        articleData.paragraphs.length
    : "";
}
function filter() {
  const query = el("search").value.trim().toLowerCase();
  let matches = 0;
  for (const row of el("transcript").children) {
    row.hidden = !row.textContent.toLowerCase().includes(query);
    if (!row.hidden) matches++;
  }
  el("empty").hidden = !!matches || !query;
  el("count").textContent = query
    ? matches + (matches === 1 ? " match" : " matches")
    : passageCount();
  el("transcript").scrollTop = 0;
  if (!query) follow();
}
el("search").oninput = filter;
function progress(index) {
  const max = Number(el("progress").max);
  const percent = Math.round((100 * index) / Math.max(1, max));
  el("progress").style.setProperty("--pos", percent + "%");
  el("progress").title = percent + "%";
  const position =
    "passage " +
    ((speechChunks[index]?.paragraph || 0) + 1) +
    " of " +
    articleData.paragraphs.length +
    " · " +
    percent +
    "%";
  el("progress").setAttribute("aria-valuetext", position);
  return position;
}
el("progress").oninput = () => {
  const index = Number(el("progress").value);
  if (index === speechIndex) controls();
  else el("status").textContent = "Seek to " + progress(index);
};
function controls() {
  if (!articleData) return;
  el("meta").textContent = articleData.words
    ? (articleData.selection ? "Selection · " : "") +
      "~" +
      Math.max(
        1,
        Math.ceil(articleData.words / (170 * Number(el("speed").value))),
      ) +
      " min"
    : "";
  const label = playing ? (paused ? "Resume" : "Pause") : "Play";
  el("play").setAttribute("aria-label", label);
  el("play").removeAttribute("aria-busy");
  el("play").title = label;
  el("play")
    .querySelector("path")
    .setAttribute(
      "d",
      playing && !paused
        ? "M5 5Q5 4 6 4H9Q10 4 10 5V19Q10 20 9 20H6Q5 20 5 19ZM14 5Q14 4 15 4H18Q19 4 19 5V19Q19 20 18 20H15Q14 20 14 19Z"
        : "M6 5Q6 3 8 4L20 11Q22 12 20 13L8 20Q6 21 6 19Z",
    );
  el("progress").value = speechIndex;
  const paragraph = speechChunks[speechIndex]?.paragraph || 0;
  const excerpt = el("excerpt");
  excerpt.textContent = speechChunks[speechIndex]?.text || "";
  el("previous").disabled = !paragraph;
  el("next").disabled = paragraph >= articleData.paragraphs.length - 1;
  el("progress").disabled = speechChunks.length < 2;
  el("stop").disabled = !playing && !previewing && !speechIndex;
  const list = el("transcript");
  const current = list.children[paragraph];
  if (!el("search").value) el("count").textContent = passageCount();
  if (current && !current.hasAttribute("aria-current")) {
    list.querySelector("[aria-current]")?.removeAttribute("aria-current");
    current.setAttribute("aria-current", "true");
    if (!el("search").value) follow();
  }
  const position = progress(speechIndex);
  el("status").classList.toggle(
    "sr-only",
    !!speechChunks.length && !el("play").disabled,
  );
  el("status").textContent = !speechChunks.length
    ? "Select text on the page, then refresh to listen."
    : (playing ? (paused ? "Paused" : "Playing") : "Ready") + " · " + position;
}
function cancel() {
  generation++;
  if (source) {
    source.onended = null;
    source.stop();
    source.disconnect();
    source = null;
  }
  previewing = false;
  el("preview").textContent = "Preview voice";
  if (synth) synth.cancel();
  playing = paused = false;
  activeUtterance = undefined;
}
function naturalSpeech(voice, preview) {
  cancel();
  const ticket = generation;
  previewing = preview;
  playing = !preview;
  el("error").textContent = "";
  controls();
  if (preview) el("preview").textContent = "Stop preview";
  audioContext ||= new AudioContext();
  audioContext.resume();
  const generate = (index) => {
    const text = preview
      ? "Welcome to Kudium. Listen to articles in the voice you prefer."
      : speechChunks[index]?.text;
    if (!text) return;
    const next = pending.then(() =>
      ticket === generation
        ? speech.synthesize(text, voice, Number(el("speed").value))
        : null,
    );
    pending = next.catch(() => {});
    return next;
  };
  async function play(request) {
    try {
      if (!request) {
        cancel();
        speechIndex = 0;
        controls();
        el("status").textContent = "Finished · ready to listen again";
        return;
      }
      if (!paused) {
        el("play").setAttribute("aria-busy", "true");
        el("status").textContent = "Preparing voice…";
      }
      const audio = await request;
      if (ticket !== generation) return;
      const buffer = audioContext.createBuffer(
        1,
        audio.samples.length,
        audio.sampleRate,
      );
      buffer.copyToChannel(new Float32Array(audio.samples), 0);
      source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContext.destination);
      const next = preview ? undefined : generate(speechIndex + 1);
      source.onended = () => {
        if (ticket !== generation) return;
        source = null;
        if (preview) {
          cancel();
          controls();
          return;
        }
        speechIndex++;
        play(next);
      };
      source.start();
      controls();
      if (preview) el("status").textContent = "Previewing voice";
    } catch {
      if (ticket !== generation) return;
      cancel();
      controls();
      el("error").textContent =
        "Could not play natural speech. Retry or choose an installed system voice.";
    }
  }
  play(generate(speechIndex));
}
function speak(preview = false) {
  if (naturalId()) return naturalSpeech(naturalId(), preview);
  if (!synth || !speechChunks.length) return;
  const voice = localVoices().find(
    (item) => item.voiceURI === el("voice").value,
  );
  if (!voice) {
    voiceList();
    return;
  }
  cancel();
  playing = true;
  const ticket = generation;
  function queue() {
    if (ticket !== generation) return;
    const chunk = speechChunks[speechIndex];
    if (!chunk) {
      playing = false;
      speechIndex = 0;
      controls();
      el("status").textContent = "Finished · ready to listen again";
      return;
    }
    const utterance = new SpeechSynthesisUtterance(chunk.text);
    activeUtterance = utterance;
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = Number(el("speed").value);
    utterance.onend = () => {
      if (ticket === generation) {
        speechIndex++;
        queue();
      }
    };
    utterance.onerror = (event) => {
      if (ticket !== generation) return;
      cancel();
      controls();
      el("error").textContent =
        "Playback stopped: " + event.error + ". Try another local voice.";
    };
    controls();
    synth.speak(utterance);
  }
  el("error").textContent = "";
  queue();
}
el("play").onclick = () => {
  if (!playing) speak();
  else {
    paused = !paused;
    if (naturalId()) {
      paused ? audioContext.suspend() : audioContext.resume();
    } else {
      paused ? synth.pause() : synth.resume();
    }
    controls();
  }
};
el("stop").onclick = () => {
  cancel();
  speechIndex = 0;
  controls();
};
function seek(index) {
  const resume = playing && !paused;
  cancel();
  speechIndex = Math.min(
    Math.max(0, index),
    Math.max(0, speechChunks.length - 1),
  );
  controls();
  if (resume) speak();
}
el("progress").onchange = () => seek(Number(el("progress").value));
for (const [id, direction] of [
  ["previous", -1],
  ["next", 1],
])
  el(id).onclick = () => {
    const paragraph = (speechChunks[speechIndex]?.paragraph || 0) + direction;
    const index = speechChunks.findIndex(
      (chunk) => chunk.paragraph === paragraph,
    );
    if (index >= 0) seek(index);
  };
for (const id of ["voice", "speed"])
  el(id).onchange = () => {
    const resume = playing,
      wasPaused = paused;
    cancel();
    controls();
    voiceControls();
    if (resume && !wasPaused) speak();
  };
el("refresh").onclick = async () => {
  el("refresh").disabled = true;
  el("error").textContent = "";
  cancel();
  controls();
  try {
    await kudiumHookPanel.invoke("article-refresh");
  } catch (error) {
    el("error").textContent = error.message;
  } finally {
    el("refresh").disabled = false;
  }
};
kudiumHookPanel.onUpdate((output) => {
  cancel();
  articleData = output.content.data;
  speechIndex = 0;
  speechChunks = [];
  articleData.paragraphs.forEach((text, paragraph) => {
    let rest = text;
    while (rest.length) {
      let cut = Math.min(220, rest.length);
      if (cut < rest.length) {
        const sentence = rest.slice(0, cut).match(/^.*[.!?](?=\s)/u)?.[0];
        const space =
          sentence?.length > 60 ? sentence.length : rest.lastIndexOf(" ", cut);
        if (space > 60) cut = space;
      }
      speechChunks.push({ text: rest.slice(0, cut), paragraph });
      rest = rest.slice(cut).trimStart();
    }
  });
  el("title").textContent = articleData.title;
  el("error").textContent = "";
  el("search").value = "";
  el("domain").textContent =
    new URL(articleData.url).hostname.replace(/^www\./, "") || "Original page";
  el("source").href = articleData.url;
  el("progress").max = Math.max(0, speechChunks.length - 1);
  el("limit").textContent = articleData.limited
    ? "Showing the first 30,000 characters. Select a later section and refresh to continue."
    : "";
  el("transcript").replaceChildren(
    ...articleData.paragraphs.map((text, paragraph) => {
      const button = document.createElement("button");
      button.className = "item";
      button.textContent = text;
      button.onclick = () => {
        seek(speechChunks.findIndex((chunk) => chunk.paragraph === paragraph));
      };
      return button;
    }),
  );
  filter();
  voiceList();
});
if (synth) synth.addEventListener("voiceschanged", voiceList);
window.addEventListener("beforeunload", cancel);
