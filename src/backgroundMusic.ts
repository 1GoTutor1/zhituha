import { getSharedAudioContext } from './sound';

const STORAGE_KEY = 'zhituha_music_volume';
const DEFAULT_VOLUME = 18;
const CHORDS = [
  [130.81, 164.81, 196, 261.63],
  [110, 164.81, 196, 246.94],
  [87.31, 130.81, 174.61, 220],
  [98, 146.83, 196, 246.94],
];
const MELODY = [523.25, 659.25, 783.99, 659.25, 587.33, 783.99, 659.25, 523.25];

let masterGain: GainNode | null = null;
let chordTimer: number | null = null;
let chordIndex = 0;

function clampVolume(value: number) {
  return Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : DEFAULT_VOLUME)));
}

export function getMusicVolume() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === null ? DEFAULT_VOLUME : clampVolume(Number(stored));
  } catch {
    return DEFAULT_VOLUME;
  }
}

function getMasterGain(context: AudioContext) {
  if (!masterGain) {
    masterGain = context.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(context.destination);
  }
  return masterGain;
}

function scheduleChord(context: AudioContext, chord: number[], time: number) {
  const master = getMasterGain(context);
  chord.forEach((frequency, index) => {
    const oscillator = context.createOscillator();
    const voice = context.createGain();
    oscillator.type = index === 0 ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(frequency, time);
    voice.gain.setValueAtTime(0.0001, time);
    voice.gain.linearRampToValueAtTime(index === 0 ? 0.045 : 0.03, time + 1.8);
    voice.gain.setValueAtTime(index === 0 ? 0.045 : 0.03, time + 6.2);
    voice.gain.linearRampToValueAtTime(0.0001, time + 7.8);
    oscillator.connect(voice);
    voice.connect(master);
    oscillator.start(time);
    oscillator.stop(time + 7.85);
  });

  MELODY.forEach((frequency, index) => {
    const start = time + 0.5 + index * 0.9;
    const oscillator = context.createOscillator();
    const noteGain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, start);
    noteGain.gain.setValueAtTime(0.0001, start);
    noteGain.gain.linearRampToValueAtTime(0.022, start + 0.1);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);
    oscillator.connect(noteGain);
    noteGain.connect(master);
    oscillator.start(start);
    oscillator.stop(start + 0.75);
  });
}

export function startBackgroundMusic() {
  if (typeof window === 'undefined' || getMusicVolume() === 0) return;
  const context = getSharedAudioContext();
  if (!context) return;
  if (context.state === 'suspended') {
    void context.resume().then(() => {
      if (context.state === 'running' && getMusicVolume() > 0) startMusicLoop(context);
    }).catch(() => undefined);
    return;
  }
  startMusicLoop(context);
}

function startMusicLoop(context: AudioContext) {
  const master = getMasterGain(context);
  master.gain.setTargetAtTime((getMusicVolume() / 100) * 0.55, context.currentTime, 0.4);
  if (chordTimer !== null) return;

  const playNextChord = () => {
    if (getMusicVolume() === 0 || context.state === 'closed') {
      stopBackgroundMusic();
      return;
    }
    scheduleChord(context, CHORDS[chordIndex % CHORDS.length], context.currentTime + 0.08);
    chordIndex += 1;
  };

  playNextChord();
  chordTimer = window.setInterval(playNextChord, 8000);
}

export function setMusicVolume(value: number) {
  const volume = clampVolume(value);
  try { localStorage.setItem(STORAGE_KEY, String(volume)); } catch { /* Keep the current setting for this session. */ }

  const context = getSharedAudioContext();
  if (context && masterGain) masterGain.gain.setTargetAtTime((volume / 100) * 0.55, context.currentTime, 0.18);
  if (volume === 0) stopBackgroundMusic();
  else startBackgroundMusic();
  return volume;
}

export function stopBackgroundMusic() {
  const context = getSharedAudioContext();
  if (chordTimer !== null && typeof window !== 'undefined') window.clearInterval(chordTimer);
  chordTimer = null;
  if (context && masterGain) masterGain.gain.setTargetAtTime(0, context.currentTime, 0.2);
}

