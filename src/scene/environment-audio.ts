import type { EnvironmentState } from './environment-state';

export function createEnvironmentAudio() {
  let audio: ReturnType<typeof start> | undefined;
  let awake = false;
  let heard = 0;
  let wildlifeAt = 0;
  let stepAt = 0;
  let levelAt = 0;

  function start() {
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    const noise = context.createBuffer(1, context.sampleRate * 5, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    function layer(type: BiquadFilterType, frequency: number) {
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter(), gain = context.createGain();
      filter.type = type;
      filter.frequency.value = frequency;
      gain.gain.value = 0;
      source.buffer = noise;
      source.loop = true;
      source.connect(filter).connect(gain).connect(master);
      source.start();
      return { filter, gain: gain.gain };
    }
    return { context, master, noise, rain: layer('highpass', 1250), wind: layer('bandpass', 360), street: layer('lowpass', 130) };
  }

  function unlock() {
    if (typeof AudioContext === 'undefined') return;
    audio ??= start();
    if (audio.context.state === 'suspended') void audio.context.resume().catch(() => {});
  }

  function noiseBurst(at: number, duration: number, frequency: number, level: number, pan: number, thunder: boolean) {
    if (!audio) return;
    const { context, master, noise } = audio;
    const source = context.createBufferSource(), filter = context.createBiquadFilter();
    const gain = context.createGain(), stereo = context.createStereoPanner();
    filter.type = thunder ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(frequency, at);
    filter.frequency.exponentialRampToValueAtTime(frequency * .32, at + duration);
    source.buffer = noise;
    stereo.pan.value = pan;
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + (thunder ? .12 : .027));
    if (thunder) {
      gain.gain.exponentialRampToValueAtTime(level * .30, at + .65);
      gain.gain.linearRampToValueAtTime(level * .58, at + .95);
    }
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
    source.connect(filter).connect(gain).connect(stereo).connect(master);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); stereo.disconnect(); };
    source.start(at, Math.random() * .5, duration);
  }

  function chirp(at: number, bird: boolean, pan: number) {
    if (!audio) return;
    const { context, master } = audio;
    const voice = context.createOscillator(), gain = context.createGain(), stereo = context.createStereoPanner();
    stereo.pan.value = pan;
    const pitch = bird ? 1500 + Math.random() * 560 : 3500 + Math.random() * 360;
    const count = bird ? 3 : 5;
    for (let i = 0; i < count; i++) {
      const t = at + i * (bird ? .15 : .086);
      voice.frequency.setValueAtTime(pitch * (bird ? 1 + i * .10 : 1), t);
      voice.frequency.exponentialRampToValueAtTime(pitch * (bird ? 1.53 - i * .05 : .97), t + .045);
      gain.gain.setValueAtTime(.0001, t);
      gain.gain.linearRampToValueAtTime(bird ? .026 : .010, t + .012);
      gain.gain.exponentialRampToValueAtTime(.0001, t + .063);
    }
    voice.connect(gain).connect(stereo).connect(master);
    voice.onended = () => { voice.disconnect(); gain.disconnect(); stereo.disconnect(); };
    voice.start(at);
    voice.stop(at + .53);
  }

  return {
    unlock,
    update(state: EnvironmentState, enabled: boolean, forward: { x: number; z: number }, speed: number, foot: number) {
      if (!audio) { heard = state.strike; return; }
      const { context, rain, wind, street, master } = audio;
      const now = context.currentTime;
      if (awake !== enabled) {
        awake = enabled;
        master.gain.setTargetAtTime(enabled ? .78 : 0, now, .19);
      }
      if (!enabled || context.state !== 'running') { heard = state.strike; return; }
      const { climate } = state;
      if (now >= levelAt) {
        levelAt = now + .12;
        rain.gain.setTargetAtTime(climate.rain * .205 + Math.min(1, speed / 12) * state.wet * .035, now, .30);
        wind.gain.setTargetAtTime(climate.wind ** 1.7 * .13 + climate.snow * .032, now, .63);
        wind.filter.frequency.setTargetAtTime(215 + climate.wind * 240 + Math.sin(state.age * 1.6) * 35, now, .35);
        street.gain.setTargetAtTime(.135 * state.activity * (1 - state.snowpack * .53), now, .63);
      }
      if (state.strike !== heard) {
        heard = state.strike;
        const pan = -Math.cos(state.strikeAngle) * forward.z + Math.sin(state.strikeAngle) * forward.x;
        const distance = state.strikeDistance;
        noiseBurst(now + distance / 343, 2.7 + distance / 740, 620 - distance * .32, .64 / (1 + distance / 530), pan, true);
      }
      if (now > wildlifeAt) {
        const bird = state.daylight > .50;
        if (climate.rain < .22 && state.temperature > (bird ? 3 : 12)) chirp(now + .01, bird, Math.random() * 1.64 - .82);
        wildlifeAt = now + 2.5 + Math.random() * (bird ? 6 : 10);
      }
      if (foot > 1 && now > stepAt && (state.snowpack > .18 || state.wet > .27)) {
        stepAt = now + Math.max(.24, .54 - foot * .062);
        noiseBurst(now, .15, state.snowpack > .18 ? 1230 : 2390, .048, 0, false);
      }
    },
  };
}
