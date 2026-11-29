import { snackerCatScript } from '../../../../packages/hooks/snacker-cat';
function fixture(random = 0.2) {
  let clock = 0;
  const events = new Map<string, (value: unknown) => void>();
  const frames: Array<(time: number) => void> = [];
  const jobs = new Set<() => void>();
  const text = jest.fn();
  const ctx = new Proxy(
    { fillText: text },
    {
      get: (target, name) =>
        name in target ? (target as any)[name] : () => {},
      set: (target, name, value) => {
        (target as any)[name] = value;
        return true;
      },
    },
  );
  const vector = () => ({ set: () => {}, z: 0 });
  class Mesh {
    position = vector();
    constructor(..._args: unknown[]) {}
  }
  class Renderer {
    setPixelRatio() {}
    setSize() {}
    render() {}
  }
  class Scene {
    add() {}
  }
  class Camera {
    position = vector();
    constructor(..._args: unknown[]) {}
  }
  class Texture {
    constructor(..._args: unknown[]) {}
  }
  const math = Object.create(Math);
  math.random = () => random;
  const createElement = jest.fn((name: string) => {
    if (name !== 'canvas')
      throw Error('Only private canvas creation is permitted');
    return { getContext: () => ctx };
  });
  const snapshot = new Function(
    'THREE',
    'scene',
    'document',
    'performance',
    'requestAnimationFrame',
    'Math',
    snackerCatScript +
      ';return ()=>({mode,x,growth,hadSnack,crumbs:particles.length,floor:floorCrumbs.length});',
  )(
    {
      WebGLRenderer: Renderer,
      Scene,
      OrthographicCamera: Camera,
      CanvasTexture: Texture,
      PlaneGeometry: Texture,
      MeshBasicMaterial: Texture,
      Mesh,
      LinearFilter: 1,
    },
    {
      canvas: { clientWidth: 240 },
      on: (name: string, callback: (value: unknown) => void) =>
        events.set(name, callback),
      after: (_delay: number, callback: () => void) => {
        jobs.add(callback);
        return () => jobs.delete(callback);
      },
    },
    { createElement },
    { now: () => clock },
    (callback: (time: number) => void) => frames.push(callback),
    math,
  );
  const advance = (ms: number) => {
    const end = clock + ms;
    while (clock < end) {
      clock = Math.min(end, clock + 40);
      const pending = frames.splice(0);
      pending.forEach((callback) => callback(clock));
    }
  };
  const overlay = (attention: boolean, progress: number) =>
    events.get('overlay-changed')!({
      attention,
      progress,
      step: Math.round(progress * 10),
      concealing: progress > 0,
    });
  return {
    snapshot,
    advance,
    overlay,
    frames,
    jobs,
    text,
    createElement,
    setRandom: (value: number) => {
      random = value;
    },
  };
}
it('animates nibbling and bounded crumbs, then acts innocent on return and stops rendering between actions', () => {
  const f = fixture();
  f.overlay(false, 0.4);
  f.advance(1000);
  expect(f.snapshot()).toMatchObject({
    mode: 'eat',
    hadSnack: true,
    crumbs: 18,
  });
  expect(f.snapshot().growth).toBeGreaterThan(0);
  f.overlay(true, 0);
  f.advance(500);
  expect(f.snapshot().mode).toBe('innocent');
  expect(f.text).not.toHaveBeenCalled();
  f.advance(1800);
  expect(f.snapshot()).toMatchObject({ hadSnack: false, growth: 0, floor: 0 });
  expect(f.frames).toHaveLength(0);
  expect(f.jobs.size).toBe(1);
  expect(f.createElement).toHaveBeenCalledTimes(1);
  expect(f.createElement).toHaveBeenCalledWith('canvas');
});
it('can choose an apology instead of innocence and keeps rapid repeated meals bounded', () => {
  const f = fixture(0.75);
  f.overlay(false, 0.5);
  f.advance(500);
  f.overlay(true, 0);
  f.advance(500);
  expect(f.snapshot().mode).toBe('sorry');
  expect(f.text).not.toHaveBeenCalled();
  for (let i = 0; i < 30; i++) f.overlay(false, 0.5);
  expect(f.snapshot().crumbs).toBe(18);
  expect(f.snapshot().floor).toBeLessThanOrEqual(16);
  expect(f.frames).toHaveLength(1);
  expect(f.jobs.size).toBe(0);
});
it('chooses and executes a random walking action from its idle timer', () => {
  const f = fixture(0);
  expect(f.jobs.size).toBe(1);
  const before = f.snapshot().x;
  [...f.jobs][0]();
  f.advance(1000);
  expect(f.snapshot().mode).toBe('walk');
  expect(f.snapshot().x).not.toBe(before);
  f.advance(1100);
  expect(f.frames).toHaveLength(0);
  expect(f.jobs.size).toBe(1);
});
