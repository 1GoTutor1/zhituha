let audioContext: AudioContext | null = null;

export function getSharedAudioContext() {
  if (typeof window === 'undefined') return null;
  try {
    const AudioContextConstructor = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextConstructor) return null;
    audioContext ??= new AudioContextConstructor();
    return audioContext;
  } catch {
    return null;
  }
}

export type UiSound = 'tap' | 'success' | 'error' | 'reward' | 'casinoBet' | 'casinoSpin' | 'casinoWin' | 'casinoLose'
  | 'mine' | 'woodcut' | 'fishing' | 'harvest' | 'delivery' | 'taxi';

export function isUiSoundEnabled() {
  try {
    return typeof window !== 'undefined' && localStorage.getItem('zhituha_sound') !== 'off';
  } catch {
    return true;
  }
}

export function toggleUiSound() {
  const enabled = !isUiSoundEnabled();
  setUiSoundEnabled(enabled);
  return enabled;
}

export function setUiSoundEnabled(enabled: boolean) {
  try { localStorage.setItem('zhituha_sound', enabled ? 'on' : 'off'); } catch { /* Sound still works for this session. */ }
  if (enabled) playUiSound();
}

const SOUND_NOTES: Record<UiSound, { frequency: number; delay: number; duration: number; volume: number; wave?: OscillatorType }[]> = {
  tap: [{ frequency: 520, delay: 0, duration: 0.045, volume: 0.035 }],
  success: [
    { frequency: 660, delay: 0, duration: 0.09, volume: 0.055 },
    { frequency: 880, delay: 0.075, duration: 0.13, volume: 0.05 },
  ],
  error: [
    { frequency: 270, delay: 0, duration: 0.11, volume: 0.055, wave: 'triangle' },
    { frequency: 196, delay: 0.085, duration: 0.15, volume: 0.045, wave: 'triangle' },
  ],
  reward: [
    { frequency: 784, delay: 0, duration: 0.12, volume: 0.055 },
    { frequency: 988, delay: 0.075, duration: 0.12, volume: 0.05 },
    { frequency: 1175, delay: 0.15, duration: 0.18, volume: 0.045 },
  ],
  casinoBet: [
    { frequency: 440, delay: 0, duration: 0.07, volume: 0.045 },
    { frequency: 660, delay: 0.06, duration: 0.1, volume: 0.045 },
  ],
  casinoSpin: [
    { frequency: 392, delay: 0, duration: 0.09, volume: 0.04 },
    { frequency: 523, delay: 0.07, duration: 0.09, volume: 0.04 },
    { frequency: 659, delay: 0.14, duration: 0.13, volume: 0.035 },
  ],
  casinoWin: [
    { frequency: 523, delay: 0, duration: 0.15, volume: 0.06 },
    { frequency: 659, delay: 0.09, duration: 0.15, volume: 0.055 },
    { frequency: 784, delay: 0.18, duration: 0.15, volume: 0.05 },
    { frequency: 1047, delay: 0.27, duration: 0.22, volume: 0.045 },
  ],
  casinoLose: [
    { frequency: 330, delay: 0, duration: 0.12, volume: 0.05, wave: 'triangle' },
    { frequency: 247, delay: 0.1, duration: 0.18, volume: 0.045, wave: 'triangle' },
  ],
  mine: [
    { frequency: 240, delay: 0, duration: 0.055, volume: 0.05, wave: 'square' },
    { frequency: 520, delay: 0.025, duration: 0.07, volume: 0.03 },
  ],
  woodcut: [
    { frequency: 180, delay: 0, duration: 0.11, volume: 0.05, wave: 'triangle' },
    { frequency: 120, delay: 0.06, duration: 0.13, volume: 0.04, wave: 'triangle' },
  ],
  fishing: [
    { frequency: 740, delay: 0, duration: 0.08, volume: 0.035 },
    { frequency: 980, delay: 0.08, duration: 0.13, volume: 0.04 },
  ],
  harvest: [
    { frequency: 480, delay: 0, duration: 0.08, volume: 0.035 },
    { frequency: 720, delay: 0.06, duration: 0.1, volume: 0.04 },
  ],
  delivery: [
    { frequency: 880, delay: 0, duration: 0.055, volume: 0.04 },
    { frequency: 1175, delay: 0.07, duration: 0.1, volume: 0.04 },
  ],
  taxi: [
    { frequency: 420, delay: 0, duration: 0.055, volume: 0.035, wave: 'square' },
    { frequency: 540, delay: 0.07, duration: 0.08, volume: 0.04, wave: 'square' },
  ],
};

export function playUiSound(kind: UiSound | boolean = 'success') {
  if (!isUiSoundEnabled() || typeof window === 'undefined') return;

  const sound = typeof kind === 'boolean' ? (kind ? 'error' : 'success') : kind;
  try {
    const context = getSharedAudioContext();
    if (!context) return;
    if (context.state === 'suspended') void context.resume();

    const now = context.currentTime;
    for (const note of SOUND_NOTES[sound]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = now + note.delay;
      oscillator.type = note.wave || 'sine';
      oscillator.frequency.setValueAtTime(note.frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(note.volume, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + note.duration + 0.01);
    }
  } catch {
    // Sound is optional; audio restrictions must not interrupt gameplay.
  }
}
