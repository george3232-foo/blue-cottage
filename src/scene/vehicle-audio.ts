import { MathUtils } from 'three';
import type { FleetModel } from './vehicle-catalog';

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

  function unlock() {
    if (!enabled || typeof AudioContext === 'undefined') return;
    if (!context) {
      context = new AudioContext();
      player = motorVoice(context);
      street = motorVoice(context);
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

  return {
    unlock, cue,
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
