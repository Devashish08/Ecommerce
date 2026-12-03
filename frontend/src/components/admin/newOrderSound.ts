// Two short tones, made in the browser so that no sound file has to be shipped.
// A browser that blocks sound before the first tap stays silent; the toast still shows.
export function playNewOrderSound(): void {
  try {
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const now = context.currentTime;
    for (const [offset, frequency] of [[0, 880], [0.18, 1175]] as const) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.16);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now + offset);
      oscillator.stop(now + offset + 0.17);
    }
    window.setTimeout(() => void context.close(), 600);
  } catch {
    // Sound is an extra; the visible alert does not depend on it.
  }
}
