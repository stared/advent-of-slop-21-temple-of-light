// A short filtered noise pulse for the sole, then the diffuse return of the hall.
export function acoustics() {
  const ctx = new AudioContext();
  const output = ctx.createGain();
  output.gain.value = 0.45;
  output.connect(ctx.destination);
  const reverb = ctx.createConvolver();
  const impulse = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel);
    for (let i = 0; i < samples.length; i++) {
      const t = i / ctx.sampleRate;
      if (t > 0.046) samples[i] = (Math.random() - 0.5) * Math.exp(-1.65 * t);
    }
  }
  reverb.buffer = impulse;
  const tail = ctx.createGain();
  tail.gain.value = 0.18;
  reverb.connect(tail).connect(output);

  const air = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
  const samples = air.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  function noise(frequency: number, gain: number, decay = 0) {
    const src = ctx.createBufferSource();
    src.buffer = air;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    const volume = ctx.createGain();
    src.connect(filter).connect(volume);
    volume.connect(output);
    volume.connect(reverb);
    const now = ctx.currentTime;
    volume.gain.setValueAtTime(0, now);
    volume.gain.linearRampToValueAtTime(gain, now + (decay ? 0.009 : 2));
    src.start(now, Math.random() * 4);
    if (decay) {
      volume.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      src.stop(now + decay);
    }
  }
  noise(150, 0.14);
  noise(620, 0.012);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void ctx.suspend();
    else void ctx.resume();
  });
  function motor(seconds: number, base: number) {
    const t = ctx.currentTime;
    noise(490, 0.34, 0.3);
    noise(135, 0.72, seconds);
    for (const ratio of [1, 1.51, 3.02, 6.09]) {
      const motor = ctx.createOscillator(),
        gain = ctx.createGain();
      motor.connect(gain);
      gain.connect(reverb);
      gain.connect(output);
      motor.frequency.setValueAtTime(base * ratio, t);
      motor.frequency.linearRampToValueAtTime(base * 1.36 * ratio, t + seconds * 0.51);
      motor.frequency.linearRampToValueAtTime(base * 0.82 * ratio, t + seconds);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.052 / ratio, t + 0.48);
      gain.gain.linearRampToValueAtTime(0, t + seconds);
      motor.start(t);
      motor.stop(t + seconds);
    }
  }
  let previous = -1;
  return {
    step() {
      noise(175 + Math.random() * 45, 1.35, 0.27);
      noise(1250, 0.069, 0.19);
    },
    space(amount: number) {
      if (amount === previous) return;
      previous = amount;
      tail.gain.setTargetAtTime(0.18 + amount * 0.85, ctx.currentTime, 0.12);
    },
    gate() {
      motor(3.55, 48);
    },
    shutter() {
      motor(6.1, 69);
    },
  };
}
