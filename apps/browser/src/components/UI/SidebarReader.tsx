import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  BookOpen,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  X,
  Download,
} from 'lucide-react';
import { passages, type Reading } from '../../browser/readAloud';
import type { IApp } from '../../types';
import type { BrowserState } from '../../browser/contracts';

// Remember listening choices for this window without retaining any page text.
let lastSpeed = 1;
let lastVoice = '';
type Voice = { id: string; name: string; lang: string };
type Props = {
  tabs: IApp[];
  states: Record<string, BrowserState>;
  onSelect: (tab: IApp) => void;
};
export function SidebarReader({ tabs, states, onSelect }: Props) {
  const [reading, setReading] = useState<Reading>();
  useEffect(
    () =>
      window.electron?.browser?.onReadAloud?.((event) => {
        setReading((previous) =>
          'stop' in event
            ? previous?.token === event.stop
              ? undefined
              : previous
            : event,
        );
      }),
    [],
  );
  const tab = tabs.find((t) => t.id === reading?.id);
  const lost = !tab || !!states[tab.id]?.discarded;
  function close() {
    if (reading)
      void window.electron.browser
        .readerSpeech(reading.token, { action: 'stop' })
        .catch(() => {});
    setReading(undefined);
  }
  useEffect(() => {
    if (reading && lost) close();
  }, [reading, lost]);
  return reading && tab && !lost ? (
    <Player
      key={reading.token}
      reading={reading}
      close={close}
      focus={() => onSelect(tab)}
    />
  ) : null;
}

function Player({
  reading,
  close,
  focus,
}: {
  reading: Reading;
  close: () => void;
  focus: () => void;
}) {
  const chunks = useMemo(() => passages(reading.text), [reading.text]);
  const [index, seek] = useState(0);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [system, setSystem] = useState<SpeechSynthesisVoice[]>([]);
  const [voice, choose] = useState<string>();
  const [speed, setSpeed] = useState(lastSpeed);
  const [paused, pause] = useState(false);
  const [settings, toggle] = useState(false);
  const [pending, setPending] = useState(true);
  const [installing, setInstalling] = useState(false);
  const [error, fail] = useState('');
  const [finished, finish] = useState(false);
  const context = useRef<AudioContext | null>(null);
  const queue = useRef(Promise.resolve());
  const ahead = useRef<{
    index: number;
    voice: string;
    speed: number;
    audio: ReturnType<typeof window.electron.browser.readerSpeech>;
  } | null>(null);
  const player = useRef<{ pause: () => void; resume: () => void } | null>(null);
  const synth = window.speechSynthesis;
  const api = window.electron.browser.readerSpeech;
  const token = reading.token;
  useEffect(() => {
    if (!reading.text) return;
    let alive = true;
    const update = () =>
      setSystem(synth?.getVoices().filter((v) => v.localService) || []);
    update();
    synth?.addEventListener('voiceschanged', update);
    api(token, { action: 'status' })
      .then((result) => {
        if (!alive) return;
        const available = result.installed ? result.voices || [] : [];
        setVoices(available);
        choose(
          available.some((v) => v.id === lastVoice) ||
            synth
              ?.getVoices()
              .some((v) => v.localService && v.voiceURI === lastVoice)
            ? lastVoice
            : !reading.lang || /^en\b/i.test(reading.lang)
              ? available[0]?.id || 'system'
              : 'system',
        );
      })
      .catch(() => {
        if (alive) choose('system');
      });
    return () => {
      alive = false;
      synth?.removeEventListener('voiceschanged', update);
      void context.current?.close();
    };
  }, [token, reading.text]);
  const local =
    system.find((v) => v.voiceURI === voice) ||
    system.find(
      (v) =>
        reading.lang && v.lang.split('-')[0] === reading.lang.split('-')[0],
    ) ||
    system[0];
  const natural = voices.some((v) => v.id === voice);
  const pausedRef = useRef(false);
  function setPaused(value: boolean) {
    pausedRef.current = value;
    pause(value);
    if (value) player.current?.pause();
    else player.current?.resume();
  }
  const [retry, restart] = useState(0);
  function jump(next: number) {
    finish(false);
    fail('');
    seek(next);
    restart((n) => n + 1);
  }
  useEffect(() => {
    if (!voice || !chunks.length || finished || installing) return;
    let valid = true,
      node: AudioBufferSourceNode | undefined,
      utterance: SpeechSynthesisUtterance | undefined;
    setPending(true);
    const end = () => {
      if (!valid) return;
      if (index + 1 < chunks.length) seek(index + 1);
      else {
        finish(true);
        setPaused(true);
      }
    };
    function problem() {
      if (!valid) return;
      setPending(false);
      setPaused(true);
      toggle(true);
      fail('Couldn’t play this voice. Choose another or retry.');
    }
    if (natural) {
      const generate = (position: number) =>
        api(token, {
          action: 'synthesize',
          text: chunks[position],
          voice,
          speed,
        });
      const cached = ahead.current;
      ahead.current = null;
      queue.current = queue.current
        .then(async () => {
          if (!valid) return;
          const audio = await (cached &&
          cached.index === index &&
          cached.voice === voice &&
          cached.speed === speed
            ? cached.audio
            : generate(index));
          if (!valid) return;
          if (!audio.samples || !audio.sampleRate) throw Error();
          const ctx = (context.current ||= new AudioContext());
          const buffer = ctx.createBuffer(
            1,
            audio.samples.length,
            audio.sampleRate,
          );
          buffer.copyToChannel(new Float32Array(audio.samples), 0);
          node = ctx.createBufferSource();
          node.buffer = buffer;
          node.connect(ctx.destination);
          node.onended = end;
          player.current = {
            pause: () => void ctx.suspend(),
            resume: () => void ctx.resume(),
          };
          if (pausedRef.current) void ctx.suspend();
          else void ctx.resume();
          node.start();
          setPending(false);
          if (index + 1 < chunks.length) {
            const next = generate(index + 1);
            ahead.current = { index: index + 1, voice, speed, audio: next };
            await next.catch(() => {
              if (ahead.current?.audio === next) ahead.current = null;
            });
          }
        })
        .catch(problem);
    } else if (local && synth) {
      const item = new SpeechSynthesisUtterance(chunks[index]);
      utterance = item;
      item.voice = local;
      item.lang = local.lang;
      item.rate = speed;
      item.onend = end;
      item.onerror = problem;
      let started = false;
      player.current = {
        pause: () => synth.pause(),
        resume: () => {
          synth.resume();
          if (!started) {
            started = true;
            synth.speak(item);
          }
        },
      };
      if (!pausedRef.current) player.current.resume();
      setPending(false);
    } else {
      const timeout = setTimeout(problem, 1200);
      return () => {
        valid = false;
        clearTimeout(timeout);
      };
    }
    return () => {
      valid = false;
      player.current = null;
      if (node) {
        node.onended = null;
        node.stop();
        node.disconnect();
      }
      if (utterance) {
        utterance.onend = null;
        utterance.onerror = null;
        synth.cancel();
      }
    };
  }, [
    chunks,
    index,
    voice,
    speed,
    finished,
    retry,
    installing,
    natural,
    natural ? '' : local?.voiceURI,
  ]);
  async function install() {
    setInstalling(true);
    fail('');
    try {
      const result = await api(token, { action: 'install' });
      if (result.installed && result.voices?.length) {
        setVoices(result.voices);
        lastVoice = result.voices[0].id;
        choose(lastVoice);
      }
    } catch {
      fail('Download failed. Please retry.');
    } finally {
      setInstalling(false);
    }
  }
  const message =
    reading.error ||
    error ||
    (installing
      ? 'Downloading…'
      : finished
        ? 'Finished'
        : paused
          ? 'Paused'
          : pending
            ? 'Preparing…'
            : reading.selection
              ? 'Selection'
              : 'Reading');
  const play = finished
    ? 'Read again'
    : error
      ? 'Retry reading'
      : paused
        ? 'Resume reading'
        : 'Pause reading';
  const disabled = !chunks.length || installing;
  return (
    <section
      className="sidebar-media-widget sidebar-reader"
      aria-label="Read aloud"
      data-empty={!!reading.error || undefined}
    >
      <div className="reader-heading">
        <button
          title={reading.title}
          onClick={focus}
          aria-label={'Open ' + reading.title}
        >
          <BookOpen size={14} />
          <span>{reading.title}</span>
        </button>
        {!reading.error && (
          <span className="reader-progress" role="status" title={message}>
            {error ? (
              'Paused'
            ) : finished || pending || installing || paused ? (
              message
            ) : (
              <>
                {index + 1} / {chunks.length}
                {reading.limited ? ' · excerpt' : ''}
              </>
            )}
          </span>
        )}
        <button aria-label="Stop reading" title="Stop reading" onClick={close}>
          <X size={14} />
        </button>
      </div>
      {(reading.error || error) && (
        <div role="alert" className="reader-error">
          {reading.error || error}
        </div>
      )}
      <div className="reader-transport">
        <button
          title="Previous passage"
          aria-label="Previous passage"
          disabled={disabled || !index}
          onClick={() => jump(index - 1)}
        >
          <SkipBack size={14} fill="currentColor" />
        </button>
        <button
          className="reader-play"
          disabled={disabled}
          title={play}
          aria-label={play}
          onClick={() => {
            if (error || finished) {
              jump(finished ? 0 : index);
              setPaused(false);
            } else setPaused(!paused);
          }}
        >
          {paused ? (
            <Play size={14} fill="currentColor" />
          ) : (
            <Pause size={14} fill="currentColor" />
          )}
        </button>
        <button
          title="Next passage"
          aria-label="Next passage"
          disabled={disabled || index + 1 >= chunks.length}
          onClick={() => jump(index + 1)}
        >
          <SkipForward size={14} fill="currentColor" />
        </button>
        <input
          style={
            {
              '--read-progress':
                (finished
                  ? 100
                  : (index * 100) / Math.max(1, chunks.length - 1)) + '%',
            } as React.CSSProperties
          }
          type="range"
          min={0}
          max={Math.max(0, chunks.length - 1)}
          value={index}
          onChange={(e) => jump(Number(e.target.value))}
          aria-label="Reading position"
          disabled={disabled || chunks.length < 2}
        />
        <button
          className="reader-speed"
          title="Reading speed"
          aria-label={'Reading speed ' + speed + '×'}
          onClick={() => {
            const speeds = [0.75, 1, 1.25, 1.5, 2];
            lastSpeed = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
            setSpeed(lastSpeed);
          }}
        >
          {speed}×
        </button>
        <button
          title="Reading voice"
          aria-label="Reading voice"
          aria-expanded={settings}
          onClick={() => toggle(!settings)}
        >
          <SlidersHorizontal size={15} />
        </button>
      </div>
      {settings && (
        <div className="reader-settings">
          <label className="reader-voice-picker" title="Choose reading voice">
            <AudioLines size={15} aria-hidden="true" />
            <select
              aria-label="Voice"
              value={voice === 'system' ? local?.voiceURI : voice}
              disabled={installing}
              onChange={(e) => {
                lastVoice = e.target.value;
                choose(lastVoice);
                jump(index);
              }}
            >
              {!!voices.length && (
                <optgroup label="Natural English">
                  {voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} · {v.lang}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="On this device">
                {system.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} · {v.lang}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          {!voices.length && (
            <button
              disabled={installing}
              title="Download natural voices · 92 MB"
              aria-label="Download natural voices · 92 MB"
              onClick={install}
            >
              <Download size={13} />
              <span>Natural voices · 92 MB</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
