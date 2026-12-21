import { useLayoutEffect, useRef, useState } from 'react';
import { Mic, Check, X, LoaderCircle, Download } from 'lucide-react';

export async function recordingPCM(blob: Blob) {
  const decoder = new OfflineAudioContext(1, 1, 16000);
  const decoded = await decoder.decodeAudioData(await blob.arrayBuffer());
  const samples = decoded.getChannelData(0);
  return new Uint8Array(
    Int16Array.from(samples, (value) =>
      Math.round(Math.max(-1, Math.min(1, value)) * 32767),
    ).buffer,
  );
}

function InputMeter({ stream }: { stream: MediaStream }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const element = canvas.current;
    const paint = element?.getContext('2d');
    if (!element || !paint || !window.AudioContext) return;
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    analyser.fftSize = 512;
    audio.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    const levels: number[] = [];
    let frame = 0,
      last = 0;
    function draw(now: number) {
      frame = requestAnimationFrame(draw);
      if (now - last < 55 || !element || !paint) return;
      last = now;
      analyser.getByteTimeDomainData(data);
      let energy = 0;
      for (const sample of data) energy += ((sample - 128) / 128) ** 2;
      levels.unshift(Math.min(1, Math.sqrt(energy / data.length) * 6));
      if (levels.length > 200) levels.pop();
      const width = element.clientWidth;
      if (element.width !== width * 2) element.width = width * 2;
      paint.clearRect(0, 0, width * 2, 48);
      paint.fillStyle = getComputedStyle(element).color;
      for (let i = 0; i < width / 4; i++) {
        const height = 4 + Math.round((levels[i] || 0) * 38);
        paint.beginPath();
        paint.roundRect(width * 2 - i * 8 - 5, (48 - height) / 2, 4, height, 2);
        paint.fill();
      }
    }
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      void audio.close();
    };
  }, [stream]);
  return <canvas height={48} ref={canvas} aria-hidden="true" />;
}

export function ChatDictation({
  append,
  fail,
}: {
  append: (text: string) => void;
  fail: (error: string) => void;
}) {
  const [phase, setPhase] = useState<
    | 'idle'
    | 'checking'
    | 'install'
    | 'downloading'
    | 'recording'
    | 'transcribing'
  >('idle');
  const [seconds, setSeconds] = useState(0);
  const session = useRef(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);
  function release() {
    window.clearInterval(timer.current);
    recorder.current?.stream.getTracks().forEach((track) => track.stop());
    recorder.current = null;
  }
  function cancel() {
    session.current++;
    release();
    setPhase('idle');
  }
  useLayoutEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel();
    };
    window.addEventListener('keydown', escape);
    window.addEventListener('pagehide', cancel);
    return () => {
      session.current++;
      release();
      window.removeEventListener('keydown', escape);
      window.removeEventListener('pagehide', cancel);
    };
  }, []);
  async function start() {
    const id = ++session.current;
    const current = () => session.current === id;
    const error = (reason: unknown) => {
      if (!current()) return;
      cancel();
      fail(
        reason instanceof Error ? reason.message : 'Could not record audio.',
      );
    };
    try {
      const install = phase === 'install';
      setPhase(install ? 'downloading' : 'checking');
      const check = await window.electron.ai.dictate(
        install ? 'install' : 'check',
      );
      if (!current()) return;
      if (check.install) {
        setPhase('install');
        return;
      }
      if (!check.ready)
        throw Error(check.error || 'Speech recognition is unavailable.');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1 },
      });
      if (!current()) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      let mic: MediaRecorder;
      try {
        mic = new MediaRecorder(stream);
      } catch (reason) {
        stream.getTracks().forEach((track) => track.stop());
        throw reason;
      }
      recorder.current = mic;
      const chunks: Blob[] = [];
      mic.ondataavailable = (e) => chunks.push(e.data);
      mic.onerror = error;
      mic.onstop = async () => {
        if (!current()) return;
        release();
        setPhase('transcribing');
        try {
          const audio = await recordingPCM(new Blob(chunks));
          if (!current()) return;
          const result = await window.electron.ai.dictate('audio', audio);
          if (!current()) return;
          if (!result.text)
            throw Error(result.error || 'No speech detected. Try again.');
          append(result.text);
          setPhase('idle');
        } catch (reason) {
          error(reason);
        }
      };
      mic.start();
      setPhase('recording');
      setSeconds(0);
      const started = Date.now();
      timer.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - started) / 1000);
        setSeconds(elapsed);
        if (elapsed >= 180 && mic.state === 'recording') mic.stop();
      }, 1000);
    } catch (reason) {
      error(reason);
    }
  }
  const recording = phase === 'recording';
  const idle = phase === 'idle';
  const install = phase === 'install';
  const label = idle
    ? 'Dictate on this Mac'
    : recording
      ? 'Stop and transcribe'
      : install
        ? 'Download Apple speech model and start dictation'
        : phase === 'checking'
          ? 'Preparing microphone'
          : phase === 'downloading'
            ? 'Downloading speech model'
            : 'Transcribing';
  return (
    <span className="chat-dictation" data-active={!idle || undefined}>
      {!idle && (
        <button
          type="button"
          title="Cancel dictation"
          aria-label="Cancel dictation"
          onClick={cancel}
        >
          <X size={15} />
        </button>
      )}
      {recording && recorder.current && (
        <>
          <span className="dictation-time" aria-label="Recording duration">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </span>
          <InputMeter stream={recorder.current.stream} />
        </>
      )}
      {!idle && !install && !recording ? (
        <span role="status">
          <LoaderCircle size={14} />
          {label}…
        </span>
      ) : (
        <button
          type="button"
          className={
            recording
              ? 'dictation-accept'
              : install
                ? 'dictation-install'
                : 'dictation-mic'
          }
          aria-label={label}
          title={label}
          onClick={() => {
            if (recording) {
              if (recorder.current?.state === 'recording')
                recorder.current.stop();
            } else void start();
          }}
        >
          {idle ? (
            <Mic size={16} />
          ) : recording ? (
            <Check size={16} strokeWidth={2.5} />
          ) : (
            <>
              <Download size={14} />
              Download speech model
            </>
          )}
        </button>
      )}
    </span>
  );
}
