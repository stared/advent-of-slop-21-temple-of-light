import { well, closedEdge } from './oculus.ts';
import { fold, axisZ } from './crossing.ts';
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { arches, span, launchHeight, schedule, filled } from './jet.ts';
import { flight, sheet, rainFlux } from './scan.ts';
import { pivot, pupil } from './eclipse.ts';

// A short contact between metal parts excites several damped resonances.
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

// A splash entrains air. Approximate the ringing of individual bubbles
// near atmospheric pressure with the Minnaert frequency, f r ≈ 3.26 m/s.
// Wrap whole decays around the ends so the buffer has no splice.
function impacts(ctx: AudioContext, rate: number, seconds: number, maxRadius: number) {
  const hz = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.round(hz * seconds), hz);
  const a = buffer.getChannelData(0);
  for (let n = 0; n < rate * seconds; n++) {
    const start = Math.floor(Math.random() * a.length);
    const radius = 0.00045 * Math.pow(maxRadius / 0.00045, Math.random());
    const f = 3.26 / radius;
    const omega = (2 * Math.PI * f) / hz;
    const damping = Math.exp(-(0.31 * f + 125) / hz);
    const strength = (0.13 + Math.pow(Math.random(), 6)) * (0.45 + 0.55 * Math.sqrt(f / 2000));
    // Short, noisy impact followed by a damped oscillation.
    let x = 0,
      y = strength;
    const dc = damping * Math.cos(omega),
      ds = damping * Math.sin(omega);
    for (let i = 0; i < (5 * hz) / (0.31 * f + 125); i++) {
      a[(start + i) % a.length]! +=
        x + (Math.random() - 0.5) * strength * 0.21 * Math.max(0, 1 - (i * 1700) / hz);
      const next = x * dc + y * ds;
      y = y * dc - x * ds;
      x = next;
    }
  }
  let power = 0;
  for (const sample of a) power += sample * sample;
  const norm = 0.086 * Math.sqrt(a.length / power);
  for (let i = 0; i < a.length; i++) a[i]! *= norm;
  return buffer;
}

export function acoustics(camera: PerspectiveCamera) {
  const ctx = new AudioContext();
  // Creating the device and synthesizing the buffers can block the main
  // thread. Prepare while the shaders compile, play only after input.
  void ctx.suspend();
  const output = ctx.createGain();
  output.gain.value = 1.48;
  output.connect(ctx.destination);
  const passage = room(ctx, output, 0.012, 0.85);
  const hall = room(ctx, output, 0.052, 3.8);
  const latch = strike(ctx, [146, 217, 363, 573, 928, 1411]);
  const stop = strike(ctx, [68, 96, 123, 194, 313]);
  const iris = strike(ctx, [189, 281, 464, 769, 1252]);
  const bearing = strike(ctx, [53, 81, 117, 185, 259, 375, 714]);
  const detent = strike(ctx, [253, 415, 623, 1094, 1792]);
  const active = new Map<PannerNode, Vector3>();
  const relative = new Vector3();

  // Uncorrelated stretches of the same pool. Only the falling water
  // excites them, starting at its actual impact positions and times.
  const rain = impacts(ctx, 3000, 6.17, 0.0061);
  const drops = impacts(ctx, 290, 5.63, 0.0042);
  function wet(point: Vector3, buffer: AudioBuffer, arrival: number, volume: number, jet = -1) {
    const source = ctx.createPanner();
    source.refDistance = 2.7;
    const level = ctx.createGain();
    level.gain.value = 0;
    level.connect(source).connect(output);
    const send = ctx.createGain();
    send.gain.value = 0.41;
    source.connect(send).connect(hall);
    let loop: AudioBufferSourceNode | undefined;
    const apparent = point.clone();
    return (clock: number, transmission: number) => {
      const ear = camera.position;
      let distance = ear.distanceTo(point);
      apparent.copy(point);
      if (jet < 0 && ear.x > fold.shutterX && transmission > 0) {
        // A direct path through the opening is unchanged. For a hidden
        // source, localize the sound at the nearest edge of the opening
        // and use the broken path for delay and geometric spreading.
        const t = (fold.shutterX - ear.x) / (point.x - ear.x);
        apparent.lerpVectors(ear, point, t);
        const mid = axisZ(fold.shutterX);
        apparent.z = MathUtils.clamp(apparent.z, mid - fold.aperture, mid + fold.aperture);
        distance = ear.distanceTo(apparent) + apparent.distanceTo(point);
        transmission *= Math.max(source.refDistance, ear.distanceTo(apparent)) / distance;
      }
      const heard = clock - distance / 343;
      const age = heard - arrival;
      if (jet >= 0 && !filled(heard, jet, schedule[jet]!.duration)) transmission = 0;
      // Acoustic power follows the number of impacts. Average over the
      // span of each source before converting power to pressure.
      const x = point.x;
      const power =
        jet < 0
          ? (rainFlux(x - 0.5, age) + 2 * rainFlux(x, age) + rainFlux(x + 0.5, age)) * 0.25
          : MathUtils.smoothstep(age, 0, 0.21);
      const gain = volume * transmission * Math.sqrt(power);
      if (!loop) {
        if (!gain) return;
        loop = ctx.createBufferSource();
        loop.buffer = buffer;
        loop.loop = true;
        loop.playbackRate.value = 0.945 + 0.11 * Math.random();
        loop.connect(level);
        active.set(source, apparent);
        loop.start(0, Math.random() * buffer.duration);
      }
      level.gain.setTargetAtTime(gain, ctx.currentTime, 0.055);
    };
  }
  const falls = Array.from({ length: 7 }, (_, i) =>
    wet(new Vector3((i - 3) * 1.5, 0.08, sheet.z), rain, flight(0), 0.161),
  );
  const mouths = arches.map(({ z }, i) =>
    wet(new Vector3(span / 2, launchHeight, z), drops, schedule[i]!.delay + schedule[i]!.duration, 0.07, i),
  );
  function water(flow: number, pipes: number, lift: number) {
    const depth = camera.position.x > 14 ? 0 : -camera.position.z;
    const via =
      MathUtils.smoothstep(lift, 0, 4) *
      (1 - MathUtils.smoothstep(camera.position.x, 12, 30)) *
      (1 - MathUtils.smoothstep(Math.abs(camera.position.z + 48), 3, 13));
    const gate = Math.max(
      via * 0.72,
      MathUtils.smoothstep(-camera.position.z, 16, 27) *
        (1 - MathUtils.smoothstep(-camera.position.z, 48, 55)) *
        (1 - MathUtils.smoothstep(camera.position.x, 12.5, 15)),
    );
    const sideDoor = 1 - 0.96 * MathUtils.smoothstep(-camera.position.x, 12, 20);
    const tunnel =
      sideDoor * MathUtils.smoothstep(depth, 45, 51) * (1 - MathUtils.smoothstep(depth, 63.5, 72));
    for (const splash of falls) splash(flow, gate);
    for (const splash of mouths) splash(pipes, tunnel);
  }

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

  return {
    playback(on: boolean) {
      if (on) void ctx.resume();
      else void ctx.suspend();
    },
    listen,
    water,
    relay(x: number, z: number) {
      contact(detent, new Vector3(x, 0.04, z), 0.054, hall);
    },
    release() {
      contact(latch, new Vector3(0, 3.1, 19.5), 0.28, passage);
    },
    waterGate(seated: boolean, high: boolean) {
      contact(
        seated ? bearing : latch,
        new Vector3(fold.shutterX, high ? 5.1 : 0.15, axisZ(fold.shutterX)),
        seated ? 0.34 : 0.24,
        hall,
      );
    },
    east(end: boolean) {
      contact(end ? stop : latch, new Vector3(15.3, 2.1, -11), end ? 0.105 : 0.25, hall);
    },
    north(end: boolean) {
      contact(end ? stop : latch, new Vector3(0, 2.1, -19.3), end ? 0.105 : 0.25, hall);
    },
    hood(uncap: boolean) {
      contact(uncap ? detent : iris, pupil, uncap ? 0.43 : 0.61, hall);
    },
    trunnion(seated: boolean) {
      const offset = new Vector3(0, 0, (seated ? -1 : 1) * 2.68);
      contact(seated ? bearing : latch, pivot.clone().add(offset), seated ? 0.71 : 0.38, hall);
    },
    shutter(seated: boolean) {
      const rail = new Vector3(well.x, well.y - 0.1, well.z + (seated ? -closedEdge : closedEdge));
      contact(seated ? bearing : latch, rail, seated ? 0.32 : 0.56, hall);
    },
  };
}
