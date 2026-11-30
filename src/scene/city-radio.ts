import { weather, type EnvironmentState } from './environment-state';

export const stations = ['Radio off', 'Harbor Jazz 88.4', 'Claywave 102.7', 'Coast Road FM'] as const;
const programs = [
  { bpm: 104, wave: 'triangle', chords: [48, 53, 50, 55], voicing: [0, 3, 7, 10],
    tracks: [
      { name: 'Blue Cup After Hours', notes: [72, -1, 75, 79, 82, 79, -1, 75, 74, -1, 77, 81, 79, -1, 72, -1] },
      { name: 'A Table by the Window', notes: [79, 82, 84, -1, 82, 75, 74, -1, 72, -1, 75, 79, 77, 74, 72, -1] },
    ], ad: 'Blue Cup Café. A warm seat and a fresh pot just off High Street.' },
  { bpm: 120, wave: 'sine', chords: [45, 41, 48, 43], voicing: [0, 4, 7, 12],
    tracks: [
      { name: 'Neon on the Cobblestones', notes: [69, 76, 81, 76, 65, 72, 77, 72, 67, 72, 79, 72, 67, 74, 79, 74] },
      { name: 'Last Bus to Parkside', notes: [76, 72, 69, 72, 77, 72, 69, 72, 79, 76, 72, 76, 79, 74, 71, 74] },
    ], ad: 'Fountain Motor Works. From a new coat of paint to that rattle you keep hearing.' },
  { bpm: 86, wave: 'triangle', chords: [43, 48, 50, 43], voicing: [0, 4, 7, 12],
    tracks: [
      { name: 'Windows Down by the Water', notes: [67, -1, 69, 71, 74, -1, 72, 67, 69, -1, 74, 76, 71, -1, 67, -1] },
      { name: 'Rolling Home', notes: [74, 71, 67, -1, 72, 76, 79, -1, 78, 74, 69, -1, 67, 71, 67, -1] },
    ], ad: 'Market Court, open for fresh bread, flowers, and everything in between.' },
] as const;

export function createCityRadio() {
  let context: AudioContext | undefined;
  let master: GainNode | undefined;
  let playing = 0;
  let step = 0;
  let next = 0;
  let announcement = '';
  let announceUntil = 0;
  let utterance: SpeechSynthesisUtterance | undefined;
  let currentTrack = '';
  const voices = new Set<OscillatorNode>();

  function unlock() {
    if (typeof AudioContext === 'undefined') return;
    try {
      if (!context) {
        context = new AudioContext();
        master = context.createGain();
        master.gain.value = 0;
        master.connect(context.destination);
      }
      if (context.state === 'suspended') void context.resume().catch(() => {});
    } catch { /* Radio captions remain usable without an audio output device. */ }
  }

  function tone(note: number, at: number, duration: number, level: number, wave: OscillatorType) {
    if (!context || !master || note < 0) return;
    const source = context.createOscillator(), envelope = context.createGain();
    source.type = wave;
    source.frequency.value = 440 * 2 ** ((note - 69) / 12);
    envelope.gain.setValueAtTime(.0001, at);
    envelope.gain.exponentialRampToValueAtTime(level, at + .021);
    envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
    source.connect(envelope).connect(master);
    source.start(at);
    source.stop(at + duration + .015);
    voices.add(source);
    source.onended = () => { source.disconnect(); envelope.disconnect(); voices.delete(source); };
  }

  function change(station: number) {
    if (station === playing) return;
    for (const voice of voices) voice.stop();
    if (utterance) globalThis.speechSynthesis.cancel();
    utterance = undefined;
    playing = station;
    next = 0;
    step = 0;
    announcement = currentTrack = '';
    announceUntil = 0;
  }

  function update(station: number, volume: number, active: boolean, state: EnvironmentState) {
    change(active ? station : 0);
    if (!playing) return '';
    const program = programs[playing - 1];
    if (!context || context.state !== 'running' || !master) return program.tracks[0].name;
    const now = context.currentTime;
    const announcing = now < announceUntil;
    master.gain.setTargetAtTime(volume * (announcing ? .18 : .62), now, .10);
    const beat = 30 / program.bpm;
    if (next < now) next = now + .025;
    while (next < now + .28) {
      const bar = Math.floor(step / 8), chord = program.chords[bar % program.chords.length];
      const track = program.tracks[Math.floor(step / 128) % program.tracks.length];
      currentTrack = track.name;
      if (step % 8 === 0) for (const interval of program.voicing) tone(chord + interval + 12, next, beat * 6.6, .032, 'sine');
      tone(track.notes[step % track.notes.length], next, beat * 1.25, .13, program.wave);
      if (step % 2 === 0) tone(chord - 12 + (step % 8 === 4 ? 7 : 0), next, beat * 1.65, .18, 'triangle');
      if (step % 2 === 1 || playing === 2) tone(step % 4 === 0 ? 37 : 96, next, .09, .065, playing === 2 ? 'triangle' : 'sine');
      if (step > 0 && step % 128 === 0) {
        announcement = (step / 128) % 2 ? `${stations[playing]}. ${weather[state.weather].label} around the square, ${Math.round(state.temperature)} degrees.` : program.ad;
        announceUntil = next + 6;
        for (const [i, note] of [72, 76, 79, 84].entries()) tone(note, next + i * .12, .28, .23, 'triangle');
        const speech = globalThis.speechSynthesis;
        const voice = volume > 0 && speech?.getVoices().find(voice => voice.localService && voice.lang.startsWith('en'));
        if (voice) {
          utterance = new SpeechSynthesisUtterance(announcement);
          utterance.voice = voice;
          utterance.rate = .92 + playing * .054;
          utterance.volume = volume * .7;
          speech.speak(utterance);
        }
      }
      step++;
      next += beat;
    }
    if (volume === 0 && utterance) { globalThis.speechSynthesis.cancel(); utterance = undefined; }
    return announcing ? announcement : currentTrack;
  }

  return { unlock, update, stop: () => change(0) };
}
