import { MathUtils } from 'three';
import type { FleetModel } from './vehicle-catalog';
import type { ContactMaterial } from './vehicle-physics';

function motorVoice(context: AudioContext) {
  const motor = context.createOscillator();
  const filter = context.createBiquadFilter();
  const volume = context.createGain();
  const panner = context.createStereoPanner();
  filter.type = 'lowpass';
  volume.gain.value = 0;
  motor.connect(filter).connect(volume).connect(panner).connect(context.destination);
  motor.start();
  return { motor, filter, volume, panner };
}

export function createVehicleAudio() {
  let context: AudioContext | undefined;
  let player: ReturnType<typeof motorVoice>;
  let street: ReturnType<typeof motorVoice>;
  let enabled = true;
  let noise: AudioBuffer | undefined;

  function unlock() {
    if (!enabled || typeof AudioContext === 'undefined') return;
    if (!context) {
      context = new AudioContext();
      player = motorVoice(context);
      street = motorVoice(context);
      noise = context.createBuffer(1, Math.ceil(context.sampleRate * .45), context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    if (context.state === 'suspended') void context.resume().catch(() => {});
  }

  function engine(voice: ReturnType<typeof motorVoice>, model?: FleetModel, speed = 0, throttle = 0, gain = 1, pan = 0) {
    if (!context) return;
    const { motor, filter, volume, panner } = voice;
    const now = context.currentTime;
    const bicycle = model?.handling.mass === 85;
    const heavy = (model?.handling.mass ?? 0) > 3000;
    const bike = model?.shape === 'bike';
    const rpm = Math.abs(speed) / (model?.handling.topSpeed ?? 16);
    const gear = MathUtils.clamp(rpm * 4 - Math.floor(rpm * 4), 0, 1);
    motor.type = bicycle ? 'triangle' : heavy ? 'square' : 'sawtooth';
    motor.frequency.setTargetAtTime(bicycle ? 19 + Math.abs(speed) * 9 :
      (heavy ? 36 : bike ? 67 : 48) * (1 + gear * 1.45 + Math.abs(throttle) * .33), now, .09);
    filter.frequency.setTargetAtTime((heavy ? 175 : bike ? 430 : 330) + Math.abs(throttle) * 290, now, .12);
    const level = bicycle ? Math.abs(speed) * .002 : .024 + Math.abs(throttle) * .025;
    panner.pan.setTargetAtTime(MathUtils.clamp(pan,-1,1),now,.075);
    volume.gain.setTargetAtTime(enabled && model ? gain*level : 0, now, .075);
  }

  function cue(kind: 'horn' | 'impact' | 'siren', strength: number, model?: FleetModel, pan = 0) {
    if (!enabled || !context || context.state !== 'running' || strength <= 0) return;
    const at = context.currentTime;
    const duration = kind === 'siren' ? .92 : kind === 'horn' ? .26 : .19;
    const sound = context.createOscillator();
    const gain = context.createGain();
    const position = context.createStereoPanner();
    position.pan.value = MathUtils.clamp(pan, -1, 1);
    sound.type = kind === 'horn' ? 'triangle' : kind === 'impact' ? 'square' : 'sine';
    const note = kind === 'horn' ? (model?.shape === 'bike' ? 490 : (model?.handling.mass ?? 0) > 3000 ? 145 : 293) :
      kind === 'siren' ? 580 : 74;
    sound.frequency.setValueAtTime(note, at);
    sound.frequency.exponentialRampToValueAtTime(kind === 'siren' ? 880 : note * .81, at + duration * .48);
    sound.frequency.exponentialRampToValueAtTime(kind === 'siren' ? note : note * .51, at + duration);
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.linearRampToValueAtTime(strength * (kind === 'impact' ? .075 : .10), at + .023);
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
    sound.connect(gain).connect(position).connect(context.destination);
    sound.onended = () => { sound.disconnect(); gain.disconnect(); position.disconnect(); };
    sound.start(at);
    sound.stop(at + duration);
  }

  function contact(material: ContactMaterial, intensity: number, pan = 0) {
    if (!enabled || !context || !noise || context.state !== 'running' || material === 'person') return;
    const profile: Record<Exclude<ContactMaterial, 'person'>, [frequency: number, duration: number, resonance: number]> = {
      stone: [180, .19, .7], wood: [580, .14, 1.25], metal: [1560, .31, 2.4],
      glass: [4200, .33, 2.2], water: [720, .27, .6], rubber: [2050, .31, 5],
    };
    const [tone, duration, resonance] = profile[material];
    const now = context.currentTime;
    const sample = context.createBufferSource(), filter = context.createBiquadFilter();
    const gain = context.createGain(), position = context.createStereoPanner();
    sample.buffer = noise;
    filter.type = 'bandpass';
    filter.Q.value = resonance;
    filter.frequency.setValueAtTime(tone, now);
    filter.frequency.exponentialRampToValueAtTime(tone * .48, now + duration);
    gain.gain.setValueAtTime(.025 + intensity * .65, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + duration);
    position.pan.value = MathUtils.clamp(pan, -1, 1);
    sample.connect(filter).connect(gain).connect(position).connect(context.destination);
    sample.onended = () => { sample.disconnect(); filter.disconnect(); gain.disconnect(); position.disconnect(); };
    sample.start(now);
    sample.stop(now + duration);
    if ((material === 'stone' || material === 'metal') && intensity > .37) cue('impact', intensity * .54, undefined, pan);
  }

  return {
    unlock, cue, contact,
    engine(model?: FleetModel, speed = 0, throttle = 0) { engine(player,model,speed,throttle); },
    nearby(model?: FleetModel, speed = 0, gain = 0, pan = 0) { engine(street,model,speed,.30,gain,pan); },
    toggle() {
      enabled = !enabled;
      if (enabled) unlock();
      else { engine(player); engine(street); }
      return enabled;
    },
  };
}
