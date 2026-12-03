let ctx: AudioContext | null = null;

/** Must be called from a user gesture once; browsers block audio until then. */
export function unlockAudio(): boolean {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return true;
  } catch {
    return false;
  }
}

/** A short two-note chime for new tickets and guest requests. No audio files to ship. */
export function chime(kind: 'order' | 'request' = 'order') {
  if (!ctx || ctx.state !== 'running') return;
  const notes = kind === 'order' ? [880, 1318.5] : [659.3, 987.8];
  const start = ctx.currentTime;
  notes.forEach((freq, i) => {
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const t = start + i * 0.16;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(t);
    osc.stop(t + 0.55);
  });
}
