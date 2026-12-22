import { Vector3, type PerspectiveCamera } from 'three';

// A short contact between metal parts excites several damped resonances.
// Only the moving mechanisms produce sound. There is no continuous bed.
function strike(ctx: AudioContext, modes: number[]) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i / ctx.sampleRate;
    const attack = 1 - Math.exp(-t * 750);
    let sample = 0;
    for (const frequency of modes) {
      const decay = Math.exp(-t * (14 + frequency * 0.036));
      sample += decay * Math.sin(2 * Math.PI * frequency * t);
    }
    samples[i] = (attack * sample) / modes.length;
  }
  return buffer;
}

// The passage returns a tight cluster of echoes. In the hall the first
// reflections arrive later and the decay lasts longer.
function room(ctx: AudioContext, output: GainNode, delay: number, duration: number) {
  const impulse = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = Math.ceil(delay * ctx.sampleRate); i < data.length; i++) {
      const t = (i / ctx.sampleRate - delay) / duration;
      data[i] = (Math.random() - 0.5) * Math.exp(-7 * t);
    }
  }
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse;
  reverb.connect(output);
  return reverb;
}

export function acoustics(camera: PerspectiveCamera) {
  const ctx = new AudioContext();
  const output = ctx.createGain();
  output.connect(ctx.destination);
  const passage = room(ctx, output, 0.012, 0.85);
  const hall = room(ctx, output, 0.052, 3.8);
  const latch = strike(ctx, [146, 217, 363, 573, 928, 1411]);
  const stop = strike(ctx, [68, 96, 123, 194, 313]);
  const iris = strike(ctx, [189, 281, 464, 769, 1252]);
  const active = new Map<PannerNode, Vector3>();
  const relative = new Vector3();

  function listen() {
    if (!active.size) return;
    camera.updateMatrixWorld();
    for (const [source, point] of active) {
      relative.copy(point).applyMatrix4(camera.matrixWorldInverse);
      source.positionX.value = relative.x;
      source.positionY.value = relative.y;
      source.positionZ.value = relative.z;
    }
  }

  function contact(buffer: AudioBuffer, point: Vector3, gain: number, space: ConvolverNode) {
    const sound = ctx.createBufferSource();
    sound.buffer = buffer;
    const level = ctx.createGain();
    level.gain.value = gain;
    const source = ctx.createPanner();
    source.panningModel = 'HRTF';
    source.refDistance = 3;
    sound.connect(level).connect(source);
    source.connect(output);
    const send = ctx.createGain();
    send.gain.value = space === hall ? 0.62 : 0.24;
    source.connect(send).connect(space);
    active.set(source, point);
    listen();
    sound.onended = () => active.delete(source);
    sound.start(ctx.currentTime + point.distanceTo(camera.position) / 343);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void ctx.suspend();
    else void ctx.resume();
  });

  return {
    listen,
    release() {
      contact(latch, new Vector3(0, 3.1, 19.5), 0.28, passage);
    },
    settle() {
      for (const side of [-1, 1]) contact(stop, new Vector3(side * 2.1, 0.2, 19.5), 0.095, passage);
    },
    shift() {
      contact(latch, new Vector3(11.37, 15, -7.5), 0.58, hall);
    },
    shutter() {
      contact(iris, new Vector3(11.37, 15, -7.5), 0.83, hall);
    },
  };
}
