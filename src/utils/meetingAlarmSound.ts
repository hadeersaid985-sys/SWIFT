/**
 * Web Audio API synthesized alarm & chime sounds for meeting reminders.
 * Runs 100% locally with zero external network or asset dependencies.
 */

class MeetingAudioAlarm {
  private ctx: AudioContext | null = null;

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!this.ctx && AudioCtx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  /**
   * Play a bright, elegant, repetitive alarm bell (زي المنبه)
   */
  public playAlarm(pattern: 'one_hour' | 'thirty_min' | 'starting' | 'test' | 'bell' | 'chime' | 'lead' | 'lead_urgent' = 'thirty_min') {
    const ctx = this.getAudioContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;

      // Repeat count based on urgency
      const repeats =
        pattern === 'starting' || pattern === 'lead_urgent'
          ? 3
          : pattern === 'thirty_min' || pattern === 'lead'
          ? 2
          : 2;

      for (let r = 0; r < repeats; r++) {
        const offset = r * 0.72;
        // Chime frequencies: distinct bright sales call chime for leads vs meeting bell
        const notes =
          pattern === 'lead' || pattern === 'lead_urgent'
            ? [659.25, 880.0, 1046.5, 1318.51] // E5, A5, C6, E6
            : pattern === 'one_hour'
            ? [523.25, 659.25, 783.99] // C5, E5, G5
            : [587.33, 739.99, 880.0, 1174.66]; // D5, F#5, A5, D6

        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();

          osc.type = pattern === 'lead' || pattern === 'lead_urgent' ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(freq, now + offset + idx * 0.11);

          // Bell envelope
          const startTime = now + offset + idx * 0.11;
          gain.gain.setValueAtTime(0.001, startTime);
          gain.gain.exponentialRampToValueAtTime(0.35, startTime + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.52);

          osc.connect(gain);
          gain.connect(ctx.destination);

          osc.start(startTime);
          osc.stop(startTime + 0.56);
        });
      }

      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(pattern === 'lead_urgent' || pattern === 'starting' ? [180, 70, 180, 70, 220] : [140, 60, 140]);
        } catch {}
      }
    } catch (e) {
      console.warn('[MeetingAlarm] Audio synthesis notice:', e);
    }
  }
}

export const meetingAlarm = new MeetingAudioAlarm();
